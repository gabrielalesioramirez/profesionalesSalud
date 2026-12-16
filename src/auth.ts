import type { Role } from "@/generated/prisma/client";
import NextAuth, { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { verifyPassword } from "@/lib/password";
import { clientIp, limit, LIMITS } from "@/lib/rate-limit";

/** Se lanza cuando se superan los intentos de login; la acción lo traduce a un mensaje. */
export class RateLimitedSignin extends CredentialsSignin {
  code = "rate_limited";
}

export const googleEnabled = Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET);

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const providers: NextAuthConfig["providers"] = [
  Credentials({
    credentials: { email: {}, password: {} },
    async authorize(raw, request) {
      const parsed = credentialsSchema.safeParse(raw);
      if (!parsed.success) return null;
      // Acá y no en la Server Action: el endpoint de Auth.js también se puede llamar directo.
      const rl = await limit(`login:${clientIp(request.headers)}:${parsed.data.email}`, LIMITS.login);
      if (!rl.ok) throw new RateLimitedSignin();
      const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
      // Se compara siempre (aunque no exista la cuenta) para no revelar emails por el tiempo de respuesta.
      const ok = await verifyPassword(parsed.data.password, user?.passwordHash);
      if (!user || !ok) return null;
      return { id: user.id, name: user.name, email: user.email, image: user.image };
    },
  }),
];

if (googleEnabled) providers.push(Google);

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/ingresar" },
  providers,
  callbacks: {
    async signIn({ user, account }) {
      // Con Google, se crea (o vincula por email) la cuenta local como paciente.
      // Google ya verificó el email, así que la cuenta queda verificada.
      if (account?.provider === "google") {
        if (!user.email) return false;
        const email = user.email.toLowerCase();
        const existing = await prisma.user.findUnique({ where: { email } });
        if (!existing) {
          await prisma.user.create({
            data: {
              email,
              name: user.name ?? email.split("@")[0],
              image: user.image,
              role: "PATIENT",
              emailVerified: new Date(),
            },
          });
        } else if (!existing.emailVerified) {
          // Cuenta creada con contraseña por alguien que nunca probó ser dueño del email:
          // se descarta esa contraseña y se cierran sus sesiones antes de vincularla.
          await prisma.user.update({
            where: { id: existing.id },
            data: {
              emailVerified: new Date(),
              passwordHash: null,
              sessionVersion: { increment: 1 },
              image: user.image ?? undefined,
            },
          });
        } else {
          await prisma.user.update({ where: { id: existing.id }, data: { image: user.image ?? undefined } });
        }
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user && token.email) {
        const dbUser = await prisma.user.findUnique({ where: { email: token.email.toLowerCase() } });
        if (dbUser) {
          token.uid = dbUser.id;
          token.role = dbUser.role;
          token.name = dbUser.name;
          token.sv = dbUser.sessionVersion;
        }
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = (token.uid as string) ?? "";
        session.user.role = (token.role as Role) ?? "PATIENT";
        session.user.sessionVersion = typeof token.sv === "number" ? token.sv : -1;
      }
      return session;
    },
  },
});
