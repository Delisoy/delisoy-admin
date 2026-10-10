import { notFound } from "next/navigation";
import { Admin } from "@/components/admin";

export function generateStaticParams() {
  return ["orders", "pos", "preparation", "event", "products"].map(
    (screen) => ({ screen }),
  );
}
export default async function Page({
  params,
}: {
  params: Promise<{ screen: string }>;
}) {
  const { screen } = await params;
  if (!["orders", "pos", "preparation", "event", "products"].includes(screen))
    notFound();
  return <Admin screen={screen} />;
}
