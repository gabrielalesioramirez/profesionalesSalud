import { SMTPServer } from "smtp-server";
import { SMTP_PORT } from "../playwright.config";

/** Servidor SMTP local que guarda los emails que manda el sitio. */
export async function startMailbox() {
  const mails: { to: string; body: string }[] = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["STARTTLS", "AUTH"],
    onData(stream, session, done) {
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("end", () => {
        // Deshace lo mínimo de quoted-printable para poder leer los enlaces.
        const body = Buffer.concat(chunks).toString().replace(/=\r\n/g, "").replace(/=3D/g, "=");
        mails.push(...session.envelope.rcptTo.map((r) => ({ to: r.address, body })));
        done();
      });
    },
  });
  await new Promise<void>((ok, fail) => {
    server.on("error", fail);
    server.listen(SMTP_PORT, "127.0.0.1", ok);
  });
  return {
    /** Primer enlace del sitio que contenga `path` en un email para esa dirección. */
    link: (to: string, path: string) =>
      mails
        .filter((m) => m.to === to)
        .flatMap((m) => m.body.match(/http:\/\/localhost:\d+[^\s"<]*/g) ?? [])
        .find((url) => url.includes(path)),
    count: (to: string) => mails.filter((m) => m.to === to).length,
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}
