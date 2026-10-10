export type Category =
  "Soy Milk" | "Soy Tea" | "Soy Pudding" | "Tang Yuan" | "Toppings";

export interface Product {
  id: string;
  name: string;
  shortName: string;
  description: string;
  category: Category;
  price: number;
  image?: string;
  badge?: string;
  tag?: string;
  customization: {
    temperature?: "Cold" | "Warm";
    defaultBase?: string;
    bases: Choice[];
    toppings: Choice[];
  };
}

export interface Choice {
  id: string;
  name: string;
  description: string;
  price: number;
  image?: string;
  badge?: string;
}

export interface CartItem {
  id: string;
  productId: string;
  name: string;
  image?: string;
  summary: string;
  unitPrice: number;
  quantity: number;
  selection: Selection;
}

export interface Selection {
  kind: "product" | "bowl";
  baseId?: string;
  brothId?: string;
  temperature?: "Cold" | "Warm";
  sweetness?: number;
  toppings: string[];
  note: string;
}
export type CartDraft = Omit<CartItem, "id">;
export interface CostBreakdown {
  subtotal: number;
  discount: number;
  packaging: number;
  tax: number;
  total: number;
}

export type SalesPeriod =
  "Preorder_Open" | "Preorder_Closed" | "Bazar_Open" | "Closed";
export type OrderSource = "Preorder" | "App_Onsite";
export type VoucherCode = "WELCOME10" | "SOYDAY5";
export interface CheckoutDraft {
  name: string;
  phone: string;
}
export type OrderStatus =
  "Confirmed" | "Preparing" | "Ready" | "Completed" | "Cancelled";

export interface Order {
  id: string;
  queue: string;
  date: string;
  purchasedAt?: string;
  status: OrderStatus;
  source: OrderSource;
  items: CartItem[];
  total: number;
  contact: string;
  note?: string;
  costs: CostBreakdown;
  rewardBeans: number;
  rewardsGranted: boolean;
}
