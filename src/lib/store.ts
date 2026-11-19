"use client";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { seedWorkspace, workspaceSchema, type Workspace, type Order } from './workspace';
import { catalogProductSchema } from './catalog';

type ServerOrder = { id:string;queue?:string;paymentProof?:{uploadedAt:string};paymentNote?:string;contact:string;customer?:{name:string;phone:string};source:Order['source'];status:Order['status'];payment:Order['payment'];method:Order['method'];date:string;note?:string;cancellationReason?:string;costs:NonNullable<Order['costs']>;items:{id:string;productId:string;name:string;summary:string;unitPrice:number;quantity:number;selection:unknown}[] };
async function all<T>(path:string):Promise<T[]> {
  const result:T[]=[];
  for(let offset=0;;offset+=100){const page=await api<T[]>(`${path}?limit=100&offset=${offset}`);result.push(...page);if(page.length<100)return result;}
}
async function load():Promise<Workspace> {
  const [orders,products,event,audit]=await Promise.all([all<ServerOrder>('/admin/orders'),all<Record<string,unknown>>('/admin/products'),api<Workspace['event']>('/event'),api<Workspace['audit']>('/admin/audit')]);
  const deadline=event.deadline?new Date(event.deadline):null;
  const localDeadline=deadline?new Date(deadline.getTime()-deadline.getTimezoneOffset()*60000).toISOString().slice(0,16):'';
  return workspaceSchema.parse({version:1,event:{...event,deadline:localDeadline},audit,unavailable:products.filter(p=>p.available===false).map(p=>p.id),catalog:products.map(p=>catalogProductSchema.parse({...p,sugarLevels:p.sugarLevels??((p.customization as {temperature?:string}).temperature?[0,25,50,75,100]:[]),defaultSugar:p.defaultSugar??((p.customization as {temperature?:string}).temperature?50:null),iceLevels:p.iceLevels??[],defaultIce:p.defaultIce??null,maxToppings:p.maxToppings??(p.customization as {toppings:unknown[]}).toppings.length})),orders:orders.map(o=>{const [name,...phone]=o.contact.split(' · ');return {...o,name:o.customer?.name??name,phone:o.customer?.phone??phone.join(' · '),note:o.note??'',items:o.items.map(i=>({...i,price:i.unitPrice}))};})});
}
export function useWorkspace() {
  const client=useQueryClient();
  const query=useQuery({queryKey:['workspace'],queryFn:load,refetchInterval:10000});
  const workspace=query.data??seedWorkspace();
  async function save(next:Workspace) {
    workspaceSchema.parse(next);
    try {
      if(JSON.stringify(next.event)!==JSON.stringify(workspace.event)) await api('/admin/event','PUT',{...next.event,deadline:next.event.deadline?new Date(next.event.deadline).toISOString():''});
      for(const product of next.catalog){
        const previous=workspace.catalog.find(p=>p.id===product.id);
        const available=!next.unavailable.includes(product.id);
        if(!previous || JSON.stringify(product)!==JSON.stringify(previous) || available!==!workspace.unavailable.includes(product.id)) await api(`/admin/products${previous?`/${product.id}`:''}`,previous?'PUT':'POST',{...product,available});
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
  return {workspace,ready:query.isSuccess,storageError:query.error?.message??'',save};
}
