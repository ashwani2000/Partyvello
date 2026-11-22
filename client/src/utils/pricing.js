export const SHIPPING_RATE_PERCENT = 15;

export const calculateShippingAmount = (productSubtotal) =>
  Math.round(productSubtotal * SHIPPING_RATE_PERCENT) / 100;
