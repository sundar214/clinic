import { ProfilePage } from "@/components/profile-page";
import { requirePage } from "@/server/page";

export const metadata = { title: "My profile" };

export default async function Profile() {
  return <ProfilePage session={await requirePage()} />;
}
