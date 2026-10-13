"use client";
import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthGate } from './auth-gate';
export function Providers({children}:{children:ReactNode}) {
  const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{staleTime:15000,retry:1},mutations:{retry:false}}}));
  return <QueryClientProvider client={client}><AuthGate>{children}</AuthGate></QueryClientProvider>;
}
