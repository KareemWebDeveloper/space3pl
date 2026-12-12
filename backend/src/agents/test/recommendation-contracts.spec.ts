import {
  type InventoryFacts, type LogisticsFacts, parseAgentOutput,
  validateInventoryRecommendation, validateLogisticsRecommendation,
} from '../recommendation-contracts';

const inventoryFacts: InventoryFacts = {
  primaryWarehouseId: 'central',
  items: [
    { productId: 'headphones', quantity: 2, inventory: [
      { warehouseId: 'central', availableQuantity: 1 },
      { warehouseId: 'east', availableQuantity: 4 },
    ] },
    { productId: 'cable', quantity: 1, inventory: [] },
  ],
};

const logisticsFacts: LogisticsFacts = {
  primaryWarehouseId: 'central', destinationZone: 'A', currency: 'USD',
  transferRoutes: [
    { id: 'east-central', originWarehouseId: 'east', destinationWarehouseId: 'central', currency: 'USD' },
    { id: 'east-other', originWarehouseId: 'east', destinationWarehouseId: 'other', currency: 'USD' },
    { id: 'west-central', originWarehouseId: 'west', destinationWarehouseId: 'central', currency: 'USD' },
    { id: 'foreign', originWarehouseId: 'east', destinationWarehouseId: 'central', currency: 'EUR' },
  ],
  shippingOptions: [
    { id: 'standard', warehouseId: 'central', destinationZone: 'A', currency: 'USD' },
    { id: 'wrong-zone', warehouseId: 'central', destinationZone: 'B', currency: 'USD' },
    { id: 'foreign', warehouseId: 'central', destinationZone: 'A', currency: 'EUR' },
  ],
};

const allocation = { productId: 'headphones', warehouseId: 'central', quantity: 1 };
const partial = { version: 1, allocations: [allocation], explanation: 'Partial allocation' };
const completeFacts: InventoryFacts = { ...inventoryFacts, items: [inventoryFacts.items[0]!] };
const complete = {
  version: 1, allocations: [allocation, { productId: 'headphones', warehouseId: 'east', quantity: 1 }],
  explanation: 'Transfer from east',
};
const strategy = {
  version: 1, strategy: { transferRouteIds: ['east-central'], shippingOptionId: 'standard' }, explanation: 'Available route',
};

describe('Agent recommendation contracts', () => {
  it('parses bounded JSON without including model output in errors', () => {
    expect(parseAgentOutput(JSON.stringify(partial))).toEqual(partial);
    expect(parseAgentOutput(`"${'x'.repeat(65534)}"`)).toHaveLength(65534);
    for (const raw of ['{ secret', `"${'x'.repeat(65535)}"`, `"${'é'.repeat(32768)}"`]) {
      expect(() => parseAgentOutput(raw)).toThrow('Invalid agent recommendation');
    }
  });

  it('accepts partial allocations but never infers missing stock', () => {
    expect(validateInventoryRecommendation(partial, inventoryFacts)).toEqual(partial);
    expect(validateInventoryRecommendation(complete, completeFacts)).toEqual(complete);
    expect(() => validateInventoryRecommendation({
      ...partial, allocations: [{ productId: 'cable', warehouseId: 'central', quantity: 1 }],
    }, inventoryFacts)).toThrow('Invalid agent recommendation');
  });

  it.each([
    [{ ...partial, version: 2 }],
    [{ ...partial, extra: true }],
    [{ ...partial, explanation: '  ' }],
    [{ ...partial, allocations: [{ ...allocation, quantity: 0 }] }],
    [{ ...partial, allocations: [{ ...allocation, quantity: 1.5 }] }],
    [{ ...partial, allocations: [{ ...allocation, quantity: Number.MAX_SAFE_INTEGER + 1 }] }],
    [{ ...partial, allocations: [{ ...allocation, warehouseId: 'unknown' }] }],
    [{ ...partial, allocations: [{ ...allocation, productId: 'unknown' }] }],
    [{ ...partial, allocations: [{ ...allocation, quantity: 2 }] }],
    [{ ...partial, allocations: [allocation, allocation] }],
    [{ ...complete, allocations: [allocation, { ...allocation, warehouseId: 'east', quantity: 2 }] }],
  ])('rejects malformed or unsupported inventory recommendations', (candidate) => {
    expect(() => validateInventoryRecommendation(candidate, inventoryFacts)).toThrow('Invalid agent recommendation');
  });

  it('accepts 200 scoped allocations and rejects the 201st', () => {
    const stocks = Array.from({ length: 201 }, (_, index) => ({ warehouseId: `warehouse-${index}`, availableQuantity: 1 }));
    const facts: InventoryFacts = {
      primaryWarehouseId: 'warehouse-0', items: [{ productId: 'product', quantity: 201, inventory: stocks }],
    };
    const allocations = stocks.map(({ warehouseId }) => ({ productId: 'product', warehouseId, quantity: 1 }));
    expect(validateInventoryRecommendation({ version: 1, allocations: allocations.slice(0, 200), explanation: 'Partial' }, facts).allocations)
      .toHaveLength(200);
    expect(() => validateInventoryRecommendation({ version: 1, allocations, explanation: 'Complete' }, facts)).toThrow();
  });

  it('accepts a scoped route and shipping option for fully allocated stock', () => {
    expect(validateLogisticsRecommendation(strategy, complete, completeFacts, logisticsFacts)).toEqual(strategy);
    expect(validateLogisticsRecommendation({ ...strategy, strategy: null }, partial, inventoryFacts, logisticsFacts))
      .toEqual({ ...strategy, strategy: null });
  });

  it('rejects a null strategy when split stock can be consolidated and shipped', () => {
    const noRoute = { version: 1, strategy: null, explanation: 'No route can consolidate the inventory.' };
    const facts = { ...logisticsFacts, shippingOptions: [
      ...logisticsFacts.shippingOptions,
      { id: 'express', warehouseId: 'central', destinationZone: 'A', currency: 'USD' },
    ] };
    expect(() => validateLogisticsRecommendation(noRoute, complete, completeFacts, facts))
      .toThrow('Invalid agent recommendation');
    expect(validateLogisticsRecommendation(strategy, complete, completeFacts, facts)).toEqual(strategy);
  });

  it('only rejects null when routes cover every allocated alternative warehouse', () => {
    const facts: InventoryFacts = {
      primaryWarehouseId: 'central',
      items: [{ productId: 'headphones', quantity: 3, inventory: [
        { warehouseId: 'central', availableQuantity: 1 },
        { warehouseId: 'east', availableQuantity: 1 },
        { warehouseId: 'west', availableQuantity: 1 },
      ] }],
    };
    const inventory = { ...complete, allocations: [
      ...complete.allocations, { productId: 'headphones', warehouseId: 'west', quantity: 1 },
    ] };
    const noStrategy = { version: 1, strategy: null, explanation: 'A required route is missing.' };
    expect(() => validateLogisticsRecommendation(noStrategy, inventory, facts, logisticsFacts)).toThrow();
    expect(validateLogisticsRecommendation(noStrategy, inventory, facts, {
      ...logisticsFacts, transferRoutes: logisticsFacts.transferRoutes.filter((route) => route.id !== 'west-central'),
    })).toEqual(noStrategy);
  });

  it('allows null when allocation, a matching route, or matching shipping is missing', () => {
    const noStrategy = { version: 1, strategy: null, explanation: 'A required option is missing.' };
    expect(validateLogisticsRecommendation(noStrategy, partial, inventoryFacts, logisticsFacts)).toEqual(noStrategy);
    expect(validateLogisticsRecommendation(noStrategy, complete, completeFacts, {
      ...logisticsFacts, transferRoutes: logisticsFacts.transferRoutes.filter((route) => route.id !== 'east-central'),
    })).toEqual(noStrategy);
    expect(validateLogisticsRecommendation(noStrategy, complete, completeFacts, {
      ...logisticsFacts, shippingOptions: logisticsFacts.shippingOptions.filter((option) => option.id !== 'standard'),
    })).toEqual(noStrategy);
    expect(validateLogisticsRecommendation(noStrategy, { version: 1, allocations: [], explanation: 'No items' }, {
      ...completeFacts, items: [],
    }, logisticsFacts)).toEqual(noStrategy);
  });

  it.each([
    [{ ...strategy, strategy: { ...strategy.strategy, transferRouteIds: [] } }],
    [{ ...strategy, strategy: { ...strategy.strategy, transferRouteIds: ['east-central', 'east-central'] } }],
    [{ ...strategy, strategy: { ...strategy.strategy, transferRouteIds: ['east-other'] } }],
    [{ ...strategy, strategy: { ...strategy.strategy, transferRouteIds: ['west-central'] } }],
    [{ ...strategy, strategy: { ...strategy.strategy, transferRouteIds: ['foreign'] } }],
    [{ ...strategy, strategy: { ...strategy.strategy, shippingOptionId: 'wrong-zone' } }],
    [{ ...strategy, strategy: { ...strategy.strategy, shippingOptionId: 'foreign' } }],
    [{ ...strategy, strategy: { ...strategy.strategy, shippingOptionId: 'unknown' } }],
    [{ ...strategy, strategy: { ...strategy.strategy, extra: true } }],
  ])('rejects routes or shipping outside the selected inventory and order facts', (candidate) => {
    expect(() => validateLogisticsRecommendation(candidate, complete, completeFacts, logisticsFacts))
      .toThrow('Invalid agent recommendation');
  });

  it('rejects an incomplete inventory strategy, invalid handoff, or inconsistent primary warehouse', () => {
    expect(() => validateLogisticsRecommendation(strategy, partial, inventoryFacts, logisticsFacts)).toThrow();
    expect(() => validateLogisticsRecommendation(strategy, { ...complete, version: 2 }, completeFacts, logisticsFacts)).toThrow();
    expect(() => validateLogisticsRecommendation(strategy, complete, completeFacts, {
      ...logisticsFacts, primaryWarehouseId: 'other',
    })).toThrow();
    expect(() => validateLogisticsRecommendation(
      { ...strategy, strategy: { transferRouteIds: [], shippingOptionId: 'standard' } },
      { version: 1, allocations: [], explanation: 'No items' },
      { ...inventoryFacts, items: [] }, logisticsFacts,
    )).toThrow();
  });

  it('allows a strategy without transfers when all stock is at the primary warehouse', () => {
    const facts = {
      ...completeFacts, items: [{ productId: 'headphones', quantity: 1, inventory: [{ warehouseId: 'central', availableQuantity: 1 }] }],
    };
    const proposal = { ...strategy, strategy: { transferRouteIds: [], shippingOptionId: 'standard' } };
    expect(validateLogisticsRecommendation(proposal, partial, facts, logisticsFacts)).toEqual(proposal);
    expect(() => validateLogisticsRecommendation({ ...proposal, strategy: null }, partial, facts, logisticsFacts))
      .toThrow('Invalid agent recommendation');
  });
});
