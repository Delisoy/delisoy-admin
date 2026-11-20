import { Admin } from '@/components/admin';

export const metadata = { title: 'Order detail | Delisoy Admin' };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; status?: string; source?: string; payment?: string; method?: string; page?: string }>;
}) {
  const [{ id }, filters] = await Promise.all([params, searchParams]);
  const query = new URLSearchParams();
  for (const key of ['q', 'status', 'source', 'payment', 'method', 'page'] as const) {
    const value = filters[key];
    if (typeof value === 'string' && value) query.set(key, value);
  }
  const backHref = query.size ? `/orders?${query}` : '/orders';
  return <Admin screen="orders" orderId={id} backHref={backHref} customerOrigin={process.env.CUSTOMER_SITE_URL || 'https://delisoy.shop'} />;
}
