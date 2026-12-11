// app/admin/client-payments/page.tsx
import ClientsOverview from "@/components/client-payments/ClientsOverview";

export const metadata = { title: "Client Payment History" };

export default function ClientPaymentsPage() {
  return <ClientsOverview />;
}
