export function withAvailability<T extends { quantityOnHand: number; reservedQuantity: number }>(item: T) {
  return { ...item, availableQuantity: item.quantityOnHand - item.reservedQuantity };
}
