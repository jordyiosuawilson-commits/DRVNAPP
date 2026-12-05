# Putting DRIVEN online

This gets the full DRIVEN app (accounts, sync across devices, you as coach, your clients) running
on your own small server with its own web address and HTTPS. It takes about 30 minutes, most of it
waiting. You need a card for the domain and the server, and a computer with a terminal (Mac:
Terminal, Windows: PowerShell).

The GitHub Pages link stays as the demo. This is the real thing.

## What it costs

| What | Where | Roughly |
|---|---|---|
| A domain | Cloudflare Registrar, Porkbun or Namecheap | 10 to 15 a year |
| A server | Hetzner Cloud (CX22) or DigitalOcean (Basic, 2 GB) | 5 to 12 a month |

Prices change; check on the sites. Anything with 2 GB of memory or more and Ubuntu 24.04 works.

## 1. Buy a domain

Pick something short your clients can type, for example `drivenperformance.app` or
`drivenpro.club` (check what is free). The app will live on a subdomain like
`app.yourdomain.com`, so the bare domain stays free for a website later.

Buy it **before** you install. Passkeys (Face ID and fingerprint sign-in) are tied to the exact
address, so changing it later means everyone sets their sign-in up again.

## 2. Create the server

On Hetzner Cloud (or DigitalOcean):

1. New project, then **Add server**.
2. Location: the one nearest you and your clients.
3. Image: **Ubuntu 24.04**.
4. Type: **CX22** (2 vCPU, 4 GB) on Hetzner, or **Basic 2 GB** on DigitalOcean.
5. SSH key: add one if you have it. Without one you get a root password by email, which is fine
   to start.
6. Create it, and copy its **IPv4 address** (four numbers like `203.0.113.10`).

## 3. Point the domain at the server

At the company you bought the domain from, open its **DNS** settings and add one record:

| Type | Name | Value |
|---|---|---|
| A | `app` | your server's IPv4 address |

On Cloudflare, set the little cloud to **DNS only** (grey), not proxied.

It usually works within minutes. You can check by opening a terminal and running
`ping app.yourdomain.com`: it should show your server's address.

## 4. Install DRIVEN

In your terminal, sign in to the server (use your server's address):

```bash
ssh root@203.0.113.10
```

Then paste this one line and press Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/jordyiosuawilson-commits/DRVNAPP/main/deploy/install.sh | sudo bash
```

It asks for the address (type `app.yourdomain.com`), then installs everything: Docker, a
firewall, the app, HTTPS, and a nightly backup. The first build takes 5 to 10 minutes. At the end
it prints your link.

## 5. Make your coach account, then lock the door

1. On your phone, open `https://app.yourdomain.com`, tap **Create new profile**, enter your
   name and confirm with Face ID or your fingerprint. **Do this first**: the first account on the
   server becomes the admin, which is you.
2. Back in the terminal on the server, lock sign-up so only people you invite can join:

   ```bash
   sudo driven lock
   ```

3. In the app: **Settings > Admin dashboard**, tap your name, then **Allow as free trainer**.
   That gives you **Settings > Trainer dashboard**, where your clients will show up.

## 6. Add a client

1. **Settings > Admin dashboard > Invite codes > New code.** Send the code to your client.
2. They open your link, tap **Create new profile**, and enter the invite code.
3. In **Settings > Trainer dashboard**, make a trainer code and send them the link it gives you.
   They tap it, choose what you can see (workouts, body weight, plan), and connect. You confirm
   them in your dashboard.

## 7. Put it on the home screen

- **iPhone:** open the link in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open it in Chrome, tap the menu, then **Install app** (or **Add to Home screen**).

It then opens full screen with the DRIVEN icon, like an app from the store.

## Looking after it

Sign in to the server (`ssh root@...`) and use:

| Command | What it does |
|---|---|
| `driven status` | Is it up and is HTTPS working |
| `sudo driven update` | Backs up, then gets the latest DRIVEN from GitHub and rebuilds |
| `sudo driven backup` | Backs up now (it also runs every night, keeping 14 days) |
| `sudo driven restore FILE` | Puts a backup back |
| `driven logs` | Shows what the app is doing (Ctrl+C to stop) |
| `sudo driven unlock` | Opens sign-up again (then `sudo driven lock` when done) |

Backups are in `/opt/driven-backups` on the server. Once a month, copy the newest one to your
own computer, so a lost server is not lost data:

```bash
scp root@203.0.113.10:/opt/driven-backups/driven-*.tar.gz .
```

Settings live in `/opt/driven/.env`. After changing one, run `sudo driven restart`.

## If something is wrong

- **The link does not open, or the browser warns about the certificate.** The A record is
  missing or wrong, or has not spread yet. Check it points at the server, wait a few minutes,
  then run `driven status`. The certificate is fetched by itself once the address works.
- **"Create new profile" asks for an invite code before you have an account.** Sign-up was
  locked too early. Run `sudo driven unlock`, make your account, then `sudo driven lock`.
- **A client cannot use Face ID or fingerprint.** They can choose **Password** when they create
  their profile.
- **A client is locked out.** In the Admin dashboard, open them and make a reset code.

## What is in this folder

| File | Job |
|---|---|
| `install.sh` | Sets up a fresh Ubuntu or Debian server (safe to run again) |
| `driven` | The day-to-day commands above |
| `compose.yml` | Builds DRIVEN from this repository and adds Caddy for HTTPS |
| `Caddyfile` | Caddy's settings: your address, HTTPS, and the visitor's real IP for the activity log |
