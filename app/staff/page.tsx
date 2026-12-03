import { redirect } from "next/navigation";

/**
 * Przekierowuje ścieżkę /staff do domyślnego mobilnego widoku personelu "Mój fotel".
 */
export default function StaffRootPage() {
    redirect("/staff/my-chair");
}
