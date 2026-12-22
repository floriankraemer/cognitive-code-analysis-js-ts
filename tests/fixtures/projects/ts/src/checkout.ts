interface Item {
  price: number;
  quantity: number;
  active: boolean;
}

export class Checkout {
  total(items: Item[], coupon: number, member: boolean): number {
    let total = 0;
    for (const item of items) {
      if (item.active) {
        if (member && item.quantity > 10) {
          total += item.price * item.quantity * 0.9;
        } else if (coupon > 0) {
          total += item.price * item.quantity - coupon;
        } else {
          total += item.price * item.quantity;
        }
      }
    }
    return total;
  }
}
