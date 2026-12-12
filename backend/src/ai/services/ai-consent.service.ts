import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '../../common/statuses';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { AgentError, abortable, abortError } from '../agent-error';

const PROVIDER = 'openai';
export const AI_CONSENT_POLICY_VERSION = 2;

@Injectable()
export class AiConsentService {
  private queue: Promise<void> = Promise.resolve();
  private readonly inFlight = new Set<AbortController>();

  constructor(private readonly prisma: PrismaService) {}

  private async locked<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  }

  async startCall<T>(start: (signal: AbortSignal) => Promise<T>, signal: AbortSignal): Promise<{ pending: Promise<T> }> {
    return this.locked(async () => {
      if (signal.aborted) throw abortError(signal);
      await abortable(this.requireActive(), signal);
      if (signal.aborted) throw abortError(signal);
      const revocation = new AbortController();
      const requestSignal = AbortSignal.any([signal, revocation.signal]);
      const request = start(requestSignal);
      this.inFlight.add(revocation);
      return { pending: abortable(request, requestSignal).finally(() => this.inFlight.delete(revocation)) };
    });
  }

  async requireActive(): Promise<void> {
    const consent = await this.prisma.aiProviderConsent.findFirst({
      where: {
        provider: PROVIDER, policyVersion: AI_CONSENT_POLICY_VERSION, revokedAt: null,
        grantedBy: { active: true, role: UserRole.OWNER },
      },
      select: { id: true },
    });
    if (!consent) throw new AgentError('CONSENT_REQUIRED');
  }

  async status() {
    const consent = await this.prisma.aiProviderConsent.findFirst({
      where: { provider: PROVIDER, revokedAt: null },
      select: {
        id: true, policyVersion: true, grantedById: true, grantedAt: true,
        grantedBy: { select: { active: true, role: true } },
      },
    });
    return {
      active: !!consent && consent.policyVersion === AI_CONSENT_POLICY_VERSION &&
        consent.grantedBy.active && consent.grantedBy.role === UserRole.OWNER,
      provider: PROVIDER,
      policyVersion: AI_CONSENT_POLICY_VERSION,
      dataShared: 'Order quantities, product and warehouse identifiers, stock, routes, shipping costs and durations, and owner-configured agent instructions.',
      exclusions: 'Business tool data excludes customer names, emails, phone numbers, addresses and unnecessary personal information. Owner instructions are not automatically redacted; do not include personal data or secrets.',
      retentionNotice: 'Provider retention and data-processing terms must be reviewed before enabling calls.',
      grant: consent ? { id: consent.id, grantedById: consent.grantedById, grantedAt: consent.grantedAt } : null,
    };
  }

  async grant(ownerId: string) {
    try {
      return await this.locked(() => this.prisma.$transaction(async (tx) => {
        const owner = await tx.user.findUnique({ where: { id: ownerId }, select: { active: true, role: true } });
        if (!owner?.active || owner.role !== UserRole.OWNER) throw new ForbiddenException('Active owner required');
        if (await tx.aiProviderConsent.findFirst({ where: { provider: PROVIDER, revokedAt: null }, select: { id: true } })) {
          throw new ConflictException('Provider consent already exists');
        }
        return tx.aiProviderConsent.create({
          data: { provider: PROVIDER, policyVersion: AI_CONSENT_POLICY_VERSION, grantedById: ownerId },
          select: { id: true, provider: true, policyVersion: true, grantedById: true, grantedAt: true },
        });
      }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Provider consent already exists');
      }
      throw error;
    }
  }

  async revoke(ownerId: string) {
    await this.locked(async () => {
      await this.prisma.$transaction(async (tx) => {
        const owner = await tx.user.findUnique({ where: { id: ownerId }, select: { active: true, role: true } });
        if (!owner?.active || owner.role !== UserRole.OWNER) throw new ForbiddenException('Active owner required');
        const updated = await tx.aiProviderConsent.updateMany({
          where: { provider: PROVIDER, revokedAt: null },
          data: { revokedAt: new Date(), revokedById: ownerId },
        });
        if (updated.count !== 1) throw new ConflictException('Provider consent is not active');
      });
      for (const controller of this.inFlight) controller.abort(new AgentError('CONSENT_REQUIRED'));
    });
    return { active: false, provider: PROVIDER };
  }
}
