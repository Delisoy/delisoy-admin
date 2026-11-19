"use client";

import Image from 'next/image';
import { useRef } from 'react';
import { api } from '@/lib/api';

const root = '/images/products';
export const catalogAssets = {
  product: ['soy-drink/delisoy-original-soy-drink', 'soy-drink/delisoy-jasmine-soy-milk-tea', 'soy-drink/delisoy-chocolate-soy-drink', 'soy-pudding/soy-pudding-bowl', 'tangyuan/tang-yuan-bowl', 'deli-signature-bowl'],
  broth: ['kuah/kuah-soy-milk', 'kuah/kuah-jasmine-milk-tea', 'kuah/kuah-chocolate-soy-milk'],
  filling: ['add-on/add-on-tang-yuan-black-sesame', 'add-on/add-on-tang-yuan-red-bean', 'add-on/add-on-tang-yuan-peanut'],
  addon: ['add-on/add-on-soy-pudding', 'add-on/add-on-jasmine-tea-jelly', 'add-on/add-on-chrysanthemum-tea-jelly', 'add-on/add-on-qq-ball', 'add-on/add-on-tang-yuan-black-sesame', 'add-on/add-on-tang-yuan-red-bean', 'add-on/add-on-tang-yuan-peanut'],
};

export async function uploadCatalogImage(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 600 * 1024)
    throw new Error('Choose PNG, JPEG, or WebP up to 600 KB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = url;
    await image.decode();
    if (image.naturalWidth > 4096 || image.naturalHeight > 4096)
      throw new Error('Image dimensions must not exceed 4096 × 4096.');
  } finally { URL.revokeObjectURL(url); }
  return api<string>('/admin/catalog-images', 'POST', file);
}

export function CatalogImageField({ image, alt = '', kind, onChange, onUpload, busy }: {
  image?: string; alt?: string; kind: keyof typeof catalogAssets;
  onChange: (path?: string) => void; onUpload: (file: File) => Promise<void>; busy: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const files = catalogAssets[kind];
  const custom = image && !files.some((file) => `${root}/${file}.webp` === image);
  return <div className="flex min-w-0 flex-wrap items-end gap-2">
    {image && <Image src={image} alt={alt} width={kind === 'product' ? 88 : 44} height={kind === 'product' ? 88 : 44} unoptimized className="aspect-square rounded-lg object-cover" />}
    <label className="grid min-w-0 flex-1 basis-36 gap-1 text-xs font-semibold">{kind === 'product' ? 'Catalog image' : 'Option image'}
      <select disabled={busy} value={custom ? 'custom' : image ?? ''} onChange={(event) => onChange(event.target.value || undefined)} className="min-h-11 w-full cursor-pointer rounded-lg border border-border bg-surface px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed">
        <option value="">No image</option>
        {custom && <option value="custom" disabled>Current image</option>}
        {files.map((file) => <option key={file} value={`${root}/${file}.webp`}>{file.split('/').at(-1)?.replace(/^(add-on-|kuah-|delisoy-)/, '').replaceAll('-', ' ')}</option>)}
      </select>
    </label>
    <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload image file" className="sr-only" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; if (file) void onUpload(file); event.target.value = ''; }} />
    <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="min-h-11 cursor-pointer rounded-lg border border-border px-3 text-xs font-semibold hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed">Upload image</button>
  </div>;
}
