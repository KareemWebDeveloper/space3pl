import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { orderAgents } from '../order-agent-registry';
import { AgentRole } from '../../tools/agent-tool.types';

const definitions = [orderAgents[AgentRole.INVENTORY], orderAgents[AgentRole.LOGISTICS]];

@Injectable()
export class AgentInstructionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    return this.read(this.prisma);
  }

  async read(db: Prisma.TransactionClient) {
    const records = await db.agent.findMany({
      where: { id: { in: definitions.map((agent) => agent.id) } },
      select: { id: true, role: true, instruction: true, instructionVersion: true },
    });
    return definitions.map((definition) => {
      const record = records.find((item) => item.id === definition.id);
      if (!record || record.role !== definition.role) throw new ConflictException('Registered agent is unavailable');
      if (record.instruction !== null && (!record.instruction.trim() || record.instruction.length > 4000)) {
        throw new ConflictException('Stored agent instruction is invalid');
      }
      return {
        id: definition.id, name: definition.name, role: definition.role,
        instruction: record.instruction ?? definition.instruction,
        defaultInstruction: definition.instruction, version: record.instructionVersion,
      };
    });
  }

  async update(id: string, instruction: string, version: number, actorId: string) {
    if (!definitions.some((definition) => definition.id === id)) throw new NotFoundException('Agent not found');
    const value = instruction.trim();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.agent.updateMany({
        where: { id, instructionVersion: version },
        data: { instruction: value, instructionVersion: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException('Agent instructions changed; refresh before saving');
      await tx.agentInstructionRevision.create({ data: {
        agentId: id, version: version + 1, instruction: value, changedById: actorId,
      } });
      const agents = await this.read(tx);
      const agent = agents.find((item) => item.id === id);
      if (!agent) throw new ConflictException('Registered agent is unavailable');
      return agent;
    });
  }
}
