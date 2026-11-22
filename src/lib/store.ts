"use client";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { orderSchema, seedWorkspace, workspaceSchema, type Workspace, type Order, type SalesSettings } from './workspace';
import { catalogProductSchema } from './catalog';

type ServerOrder = Omit<Order, 'name' | 'phone' | 'note' | 'items'> & {contact:string;customer?:{name:string;phone:string};note?:string;items:(Omit<Order['items'][number], 'price'> & {unitPrice:number})[]};
function toOrder(order: ServerOrder): Order {
  const [name, ...phone] = order.contact.split(' · ');
  return orderSchema.parse({ ...order, name: order.customer?.name ?? name, phone: order.customer?.phone ?? phone.join(' · '), note: order.note ?? '', items: order.items.map(item => ({ ...item, price: item.unitPrice })) });
}
export async function fetchOrder(path: string, method = 'GET', body?: unknown) {
  return toOrder(await api<ServerOrder>(path, method, body));
}
async function all<T>(path:string):Promise<T[]> {
  const result:T[]=[];
  for(let offset=0;;offset+=100){const page=await api<T[]>(`${path}?limit=100&offset=${offset}`);result.push(...page);if(page.length<100)return result;}
}
async function load():Promise<Workspace> {
  const [orders,products,event,audit]=await Promise.all([all<ServerOrder>('/admin/orders'),all<Record<string,unknown>>('/admin/products'),api<Workspace['event']>('/event'),api<Workspace['audit']>('/admin/audit')]);
  return workspaceSchema.parse({version:1,event,audit,unavailable:products.filter(p=>p.available===false).map(p=>p.id),catalog:products.map(p=>catalogProductSchema.parse({...p,sugarLevels:p.sugarLevels??((p.customization as {temperature?:string}).temperature?[0,25,50,75,100]:[]),defaultSugar:p.defaultSugar??((p.customization as {temperature?:string}).temperature?50:null),iceLevels:p.iceLevels??[],defaultIce:p.defaultIce??null,maxToppings:p.maxToppings??(p.customization as {toppings:unknown[]}).toppings.length})),orders:orders.map(toOrder)});
}
export function useWorkspace({ poll = true }: { poll?: boolean } = {}) {
  const client=useQueryClient();
  const query=useQuery({queryKey:['workspace'],queryFn:load,refetchInterval:poll ? 10000 : false});
  const workspace=query.data??seedWorkspace();
  async function saveEventDetails(details: { name: string; location: string; date: string; start: string; end: string; deadline: string }) {
    const { name, location, date, pickup, deadline } = await api<Workspace['event']>('/admin/event/details', 'PATCH', details);
    await client.cancelQueries({ queryKey: ['workspace'] });
    client.setQueryData<Workspace>(['workspace'], current => current && ({ ...current, event: { ...current.event, name, location, date, pickup, deadline } }));
    void client.invalidateQueries({ queryKey: ['workspace'] });
  }
  async function setAvailability(id: string, available: boolean) {
    const saved = await api<{ available: boolean }>(`/admin/products/${encodeURIComponent(id)}/availability`, 'PATCH', { available });
    await client.cancelQueries({ queryKey: ['workspace'] });
    client.setQueryData<Workspace>(['workspace'], current => current && ({ ...current, unavailable: [...current.unavailable.filter(productId => productId !== id), ...(saved.available ? [] : [id])] }));
    void client.invalidateQueries({ queryKey: ['workspace'] });
  }
  async function saveProduct(product: Workspace['catalog'][number], isNew: boolean) {
    const draft = catalogProductSchema.parse(product);
    const saved = await api<typeof draft>(isNew ? '/admin/products' : `/admin/products/${encodeURIComponent(draft.id)}`, isNew ? 'POST' : 'PUT', draft);
    await client.cancelQueries({ queryKey: ['workspace'] });
    client.setQueryData<Workspace>(['workspace'], current => current && ({ ...current, catalog: isNew ? [...current.catalog.filter(item => item.id !== draft.id), { ...draft, ...saved }] : current.catalog.map(item => item.id === draft.id ? { ...draft, ...saved } : item) }));
    void client.invalidateQueries({ queryKey: ['workspace'] });
  }
  async function saveSalesSettings(settings: SalesSettings) {
    await api('/admin/event/sales', 'PATCH', settings);
    await client.invalidateQueries({ queryKey: ['workspace'] });
  }
  async function createWalkIn(order: Order) {
    if (order.items.some(item => !item.selection)) throw new Error('Re-add items before checkout.');
    try {
      return await fetchOrder('/admin/orders', 'POST', {
        requestKey: order.requestKey,
        items: order.items.map(item => ({ productId: item.productId, quantity: item.quantity, selection: item.selection })),
        contact: { name: order.name, phone: order.phone, orderType: 'Pickup', address: '' },
        note: order.note, voucher: false, method: 'QRIS', verifiedTotal: order.costs?.total,
      });
    } finally {
      void client.invalidateQueries({ queryKey: ['workspace'] });
    }
  }
  async function save(next:Workspace) {
    workspaceSchema.parse(next);
    try {
      for(const product of next.catalog){
        const previous=workspace.catalog.find(p=>p.id===product.id);
        if(!previous || JSON.stringify(product)!==JSON.stringify(previous)) await api(`/admin/products${previous?`/${product.id}`:''}`,previous?'PUT':'POST',product);
      }
      for(const order of next.orders){
        const previous=workspace.orders.find(o=>o.id===order.id);
        if(!previous) {
          if(order.items.some(i=>!i.selection)) throw new Error('Re-add items before checkout.');
          await api('/admin/orders','POST',{requestKey:order.requestKey,items:order.items.map(i=>({productId:i.productId,quantity:i.quantity,selection:i.selection})),contact:{name:order.name,phone:order.phone,orderType:'Pickup',address:''},note:order.note,voucher:false,method:'QRIS',verifiedTotal:order.costs?.total});
        } else {
          if(order.payment!==previous.payment) await api(`/admin/orders/${order.id}/payment`,'PATCH',{method:order.method,proofUploadedAt:order.paymentProof?.uploadedAt});
          if(order.status!==previous.status) await api(`/admin/orders/${order.id}/status`,'PATCH',order.status==='Cancelled'?{status:order.status,cancellationReason:order.cancellationReason}:{status:order.status});
        }
      }
    } finally { await client.invalidateQueries({queryKey:['workspace']}); }
  }
  return {workspace,ready:query.data !== undefined,storageError:query.error?.message??'',retryWorkspace:query.refetch,updatedAt:query.dataUpdatedAt,refreshing:query.isFetching,save,saveProduct,saveEventDetails,saveSalesSettings,setAvailability,createWalkIn};
}
