"use client";
import Image from 'next/image';
import { useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ChevronsUpDown, Eye, EyeOff, Leaf, LogOut } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

export function AuthGate({ children }: { children: ReactNode }) {
  const client=useQueryClient();
  const me=useQuery({queryKey:['me'],queryFn:()=>api<{role:string;name:string}>('/auth/me'),retry:false});
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[show,setShow]=useState(false);
  async function logout(){setError('');try{await api('/auth/logout','POST');client.clear();window.location.reload();}catch(error){setError(error instanceof Error?error.message:'Could not sign out.');}}
  if(me.data?.role==='admin')return <>{children}</>;
  const disconnected=me.error&&!(me.error instanceof ApiError&&me.error.status===401);
  const field='mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-4 text-base outline-none transition-colors focus:border-primary';
  return <main id="main-content" className="grid min-h-dvh lg:grid-cols-[1fr_1fr]">
    <aside className="hidden flex-col justify-between bg-primary p-12 text-surface lg:flex xl:p-16"><Image src="/images/branding/logo.png" alt="Delisoy" width={220} height={70} className="h-auto w-48 rounded-xl bg-background p-3" priority/><div className="max-w-md"><Leaf size={44} strokeWidth={1} className="mb-8 text-sage"/><p className="mb-5 text-xs tracking-[.2em] text-sage">THE STAFF WORKSPACE</p><h1 className="font-editorial text-5xl/[1.15] xl:text-6xl">A calmer day<br/>at the booth.</h1><p className="mt-6 max-w-sm text-sm leading-7 text-surface/80">Keep the menu fresh, prepare each order, and make every pickup a little more thoughtful.</p></div><p className="text-xs text-surface/70">Delisoy · Campus bazaar operations</p></aside>
    <section className="flex items-center justify-center px-6 py-12 sm:px-12"><div className="w-full max-w-sm"><Image src="/images/branding/logo.png" alt="Delisoy" width={180} height={58} className="mb-12 h-auto w-40 lg:hidden" priority/><p className="mb-3 text-[11px] font-semibold tracking-[.16em] text-muted">STAFF ACCESS</p><h2 className="font-editorial text-4xl font-medium">Welcome back.</h2><p className="mt-3 text-sm leading-6 text-muted">Sign in to manage your bazaar workspace.</p>
    {me.data?<div className="mt-8 rounded-2xl bg-soft p-5"><p>Admin access is required for this workspace.</p><button onClick={()=>void logout()} className="mt-3 min-h-11 font-semibold underline">Sign out and switch account</button></div>:<form className="mt-8 space-y-5" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError('');const data=new FormData(e.currentTarget);try{const account=await api<{role:string;name:string}>('/auth/login','POST',{email:data.get('email'),password:data.get('password')});client.setQueryData(['me'],account);}catch(error){setError(error instanceof Error?error.message:'We could not connect. Please try again.');}finally{setBusy(false);}}}>
      <label className="block text-xs font-semibold">Work email<input name="email" type="email" maxLength={254} autoComplete="username" required placeholder="you@delisoy.com" className={field}/></label>
      <div><label htmlFor="staff-password" className="block text-xs font-semibold">Password</label><div className="relative"><input id="staff-password" name="password" type={show?'text':'password'} autoComplete="current-password" required minLength={12} maxLength={128} className={`${field} pr-14`}/><button type="button" onClick={()=>setShow(!show)} aria-label={show?'Hide password':'Show password'} aria-pressed={show} className="absolute right-1 bottom-0 grid size-12 place-items-center text-muted">{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></div>
      {error&&<p role="alert" className="rounded-xl bg-soft p-4 text-sm leading-6 text-error">{error}</p>}
      <button disabled={busy||me.isPending} className="flex min-h-12 w-full items-center justify-between rounded-full bg-primary px-6 text-sm font-semibold text-surface transition-colors hover:bg-primary/90 disabled:opacity-50"><span>{busy?'Signing in…':me.isPending?'Checking session…':'Sign in'}</span><ArrowRight size={18}/></button>
    </form>}
    {disconnected&&<div role="alert" className="mt-5 rounded-xl bg-soft p-4 text-xs leading-6 text-muted"><p>Workspace connection is unavailable. You can try signing in again when the API is online.</p><button onClick={()=>void me.refetch()} className="min-h-11 font-semibold text-primary underline">Retry connection</button></div>}
    <p className="mt-8 border-t border-border pt-5 text-xs leading-6 text-muted">Staff accounts are provided by your administrator. Customer accounts do not have workspace access.</p></div></section>
  </main>;
}

export function SidebarAccount() {
  const client = useQueryClient();
  const account = client.getQueryData<{ name: string; role: string }>(['me']);
  const menu = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function logout() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/auth/logout', 'POST');
      menu.current?.hidePopover();
      client.clear();
      window.location.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not sign out. Please try again.');
      setBusy(false);
    }
  }
  return <div className="relative border-t border-border pt-3">
    <button type="button" popoverTarget="account-menu" className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-3 text-left transition-colors duration-fast hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" aria-label={`Account: ${account?.name ?? 'Delisoy team'}`}>
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-sage/35 font-editorial text-lg text-primary">{account?.name.trim().charAt(0).toUpperCase() || 'D'}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{account?.name ?? 'Delisoy team'}</span><span className="mt-1 block text-xs text-muted">Staff account</span></span>
      <ChevronsUpDown size={16} className="shrink-0 text-muted" />
    </button>
    <div ref={menu} id="account-menu" popover="auto" className="fixed inset-auto bottom-24 left-5 m-0 max-h-[calc(100dvh-7rem)] w-[208px] overflow-y-auto rounded-2xl border border-border bg-surface p-2 text-foreground shadow-floating">
      <p className="break-words border-b border-border px-3 py-3 text-xs text-muted">Signed in as <span className="mt-1 block font-semibold text-foreground">{account?.name ?? 'Delisoy team'}</span></p>
      <button type="button" disabled={busy} onClick={() => void logout()} className="mt-1 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-primary transition-colors duration-fast hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"><LogOut size={17} />{busy ? 'Signing out…' : 'Sign out'}</button>
      {error && <p role="alert" className="px-3 py-2 text-xs leading-5 text-error">{error}</p>}
    </div>
  </div>;
}
