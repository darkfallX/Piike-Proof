import Ticket from "@/ui/Ticket";
export default async function Page({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return <Ticket code={(await params).code.toUpperCase()} buyer={true} />;
}
