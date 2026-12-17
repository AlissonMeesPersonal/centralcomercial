"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { NeonAuthUIProvider } from "@neondatabase/auth-ui";
import { authClient } from "../lib/auth/client";
import { authPtBR } from "../lib/auth/pt-BR";
export function Providers({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <NeonAuthUIProvider
      authClient={authClient}
      Link={Link}
      localization={authPtBR}
      navigate={router.push}
      replace={router.replace}
      onSessionChange={() => {
        // Durante o cadastro por convite, a verificação OTP é controlada
        // localmente. Um refresh automático desmontava a tela do código.
        if (pathname === "/auth/sign-up") return;
        router.refresh();
      }}
      emailOTP
      redirectTo="/?page=manage-units"
    >
      {children}
    </NeonAuthUIProvider>
  );
}
