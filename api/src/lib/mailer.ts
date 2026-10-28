export interface Mailer {
  sendMagicLink(email: string, url: string): Promise<void>
}

/** Development only: prints the link instead of emailing it. */
export const consoleMailer: Mailer = {
  async sendMagicLink(email, url) {
    console.log(`\n[magic link] ${email}\n${url}\n`)
  },
}
