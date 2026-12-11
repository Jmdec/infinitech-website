// app/admin/client-payments/[id]/page.tsx
import ClientPaymentDetail from "@/components/client-payments/ClientPaymentDetail";

export const metadata = { title: "Client Payments" };

export default async function ClientPaymentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ClientPaymentDetail clientId={Number(id)} />;
}
