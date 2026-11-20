import { Join } from "@/components/join/join";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Join code={code} />;
}
