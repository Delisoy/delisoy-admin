import type { Metadata } from 'next';
import { Admin } from '@/components/admin';

export const metadata: Metadata = { title: 'Sales & Preparation Analytics · Delisoy' };

export default function Page() {
  return <Admin screen="analytics" />;
}
