import { redirect } from "next/navigation";

/** La signature se règle désormais sur la page « Modèles d'e-mails et signature ». */
export default function PageSignature() {
  redirect("/emails/modeles#signature");
}
