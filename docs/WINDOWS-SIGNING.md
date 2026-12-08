# Signing the Windows installer

Unsigned, `Wavelength_X.Y.Z_x64-setup.exe` makes Windows show **"Windows protected your PC"** (SmartScreen)
on every new version, and people have to click **More info → Run anyway**. Signing it with a certificate that
Windows trusts replaces "Unknown publisher" with your name and lets the installer build a reputation.

`release.yml` already does the signing. It is **off until the secrets exist**: with no Azure secrets the
Windows job builds exactly as before, unsigned. This page is what you buy, set up and paste in to turn it on.

## What to expect

- **Signing doesn't make the warning vanish on day one.** Since 2024 every certificate type, EV included,
  starts with no SmartScreen reputation. The warning fades as people download and run signed builds without
  trouble. Microsoft doesn't publish how many downloads or how long that takes.
  Reputation sticks to the verified identity behind the certificate, so it carries over from release to release.
- The installer, the uninstaller and `Wavelength.exe` (both inside the installer and the portable copy) are all
  signed and timestamped, so they stay valid after the certificate itself expires.
- In-app updates keep working. The update `.sig` files (see [RELEASING.md](RELEASING.md#update-signing)) are made
  after Authenticode signing, so they match the signed files.
- Test builds (`test-build.yml`) and local builds stay unsigned. Only release builds are signed.

## The options

Prices as of December 2026.

| Option | Cost | Who can get it | Works in GitHub Actions? | Wired up here? |
| --- | --- | --- | --- | --- |
| **Azure Artifact Signing** (was "Trusted Signing") | $9.99 a month (Basic, 5,000 signatures) | Individuals in the **US or Canada** only. Organisations in the US, Canada, EU, UK and a few more | Yes | **Yes** |
| **SignPath Foundation** | Free | Open-source projects that pass their review | Yes, through SignPath's own GitHub integration | No |
| **Certum Open Source Code Signing (cloud)** | €49 for the first year | Individuals anywhere; the certificate says "Open Source Developer" + your name | Awkward: each signing needs a code from the SimplySign phone app | No |
| OV certificate (SSL.com, Sectigo, DigiCert…) | about $130–300 a year, plus cloud-signing fees | Anyone, worldwide | Yes, with the vendor's cloud signing tool | No |
| EV certificate | $400+ a year | Companies | Yes | No (no SmartScreen advantage any more) |

**Recommendation:** Azure Artifact Signing if you live in the US or Canada. It's the cheapest option that runs
unattended in the release workflow, Microsoft runs it, and the certificates are short-lived and renewed for you,
so there's no private key to lose or leak.

If you live elsewhere, an individual can't use Azure. Then:
- **SignPath Foundation** is free and fits Wavelength's MIT licence, but it has strict terms: every part must
  be open source, the project needs a "Code signing policy" section on its home page naming its authors,
  reviewers and approvers, everyone with access needs two-factor sign-in, each release is approved by hand on
  SignPath, and the certificate is issued to SignPath Foundation rather than to you. Wiring it in means a
  different workflow step (upload the build to SignPath, download the signed files), so ask for that change if
  you go this way.
- **Certum** at €49 is the cheapest certificate in your own name, but signing needs the phone app, so you'd
  sign releases by hand on your PC with `signtool` rather than in Actions.
- An **OV certificate with cloud signing** (for example SSL.com with eSigner) works unattended worldwide and costs
  the most. It also needs a different workflow step.

## Setting up Azure Artifact Signing

Budget an hour of clicking, then **1 to 30 business days** for Microsoft to check your identity. Nothing in the
repo changes until the last step.

### 1. Azure account

1. Sign in at <https://portal.azure.com> with a personal Microsoft account and create a **Pay-As-You-Go**
   subscription (a card is needed; the free trial works until it asks you to upgrade).
2. Under **Cost Management + Billing → Billing profiles / Properties**, make sure the account type is
   **Individual** and the legal name and address match your government ID exactly. Validation fails otherwise.
3. **Subscriptions → your subscription → Resource providers**, find `Microsoft.CodeSigning`, **Register**.

### 2. Signing account

1. Search the portal for **Artifact Signing Accounts → Create**.
2. Pick a new resource group (e.g. `wavelength-signing`), an account name (e.g. `wavelengthsign`, 3–24 letters
   and numbers), a region near you, and the **Basic** pricing tier.
3. Note the region's **endpoint**; it becomes the `AZURE_SIGNING_ENDPOINT` secret:

   | Region | Endpoint |
   | --- | --- |
   | East US | `https://eus.codesigning.azure.net` |
   | West US 2 | `https://wus2.codesigning.azure.net` |
   | Central US | `https://cus.codesigning.azure.net` |
   | West Europe | `https://weu.codesigning.azure.net` |
   | North Europe | `https://neu.codesigning.azure.net` |

   The full list is in Microsoft's [quickstart](https://learn.microsoft.com/azure/artifact-signing/quickstart).

### 3. Prove who you are

1. On the signing account: **Access control (IAM) → Add role assignment → Artifact Signing Identity Verifier**,
   and give it to yourself (the owner doesn't have it by default, so **New identity** stays greyed out).
2. **Identity validation → New identity → Public → Individual.** Fill in your legal name and address as they
   appear on your ID.
3. When the status turns **Action Required**, follow the link (it's also emailed to you) to scan your ID and a
   selfie. Wait for **Completed**.

### 4. Certificate profile

**Certificate profiles → Create → Public Trust.** Give it a name (e.g. `wavelength`, 5–100 letters and numbers),
choose the identity you just validated, **Create**. This name becomes `AZURE_SIGNING_PROFILE`.

### 5. A login for GitHub Actions

1. **Microsoft Entra ID → App registrations → New registration**, name it `wavelength-github-signing`,
   **Register**. Copy the **Application (client) ID** and **Directory (tenant) ID**.
2. **Certificates & secrets → New client secret**, 24 months. Copy the **Value** straight away (it's shown once).
   Put a reminder in your calendar to make a new one before it expires.
3. Back on the signing account: **Access control (IAM) → Add role assignment → Artifact Signing Certificate
   Profile Signer**, and give it to `wavelength-github-signing`. This is the only permission the app needs.

### 6. GitHub secrets

In the repo: **Settings → Secrets and variables → Actions → New repository secret**, add all six:

| Secret | Value |
| --- | --- |
| `AZURE_TENANT_ID` | Directory (tenant) ID from step 5 |
| `AZURE_CLIENT_ID` | Application (client) ID from step 5 |
| `AZURE_CLIENT_SECRET` | the client secret's **Value** from step 5 |
| `AZURE_SIGNING_ENDPOINT` | the endpoint from step 2, e.g. `https://eus.codesigning.azure.net` |
| `AZURE_SIGNING_ACCOUNT` | the signing account name from step 2 |
| `AZURE_SIGNING_PROFILE` | the certificate profile name from step 4 |

The next published release is signed. To try it first, publish a pre-release (see
[RELEASING.md](RELEASING.md#option-b-github-pre-release-shareable-link)) or re-run **Release builds** for the
latest tag, which replaces its Windows files with signed ones.

## How it works

In the `windows` job of `.github/workflows/release.yml`:

1. **Windows code signing** checks the secrets. With none it prints a notice and the build carries on unsigned.
   With some but not all, it fails, so a half-finished setup can't quietly ship unsigned builds. With all six,
   it installs [`artifact-signing-cli`](https://github.com/Levminer/trusted-signing-cli) (pinned to 0.12.0) and
   writes `src-tauri/tauri.signing.conf.json`, a config overlay that sets Tauri's
   [`bundle.windows.signCommand`](https://v2.tauri.app/distribute/sign/windows/).
2. **Build** runs `tauri build --config src-tauri/tauri.signing.conf.json`. Tauri calls the sign command for
   `Wavelength.exe` before packing it, then for the uninstaller and the finished installer.
3. **Check the Windows signature** fails the job unless both the installer and `Wavelength.exe` have a valid,
   timestamped signature, so nothing unsigned is uploaded by mistake when signing is meant to be on.
4. **Upload to release** makes the update `.sig` files from the signed files and attaches everything.

The Azure secret only ever reaches the signing tool. The certificate's private key never leaves Microsoft's
hardware, so there's no `.pfx` to store or lose.

## When it fails

| Symptom | Likely cause |
| --- | --- |
| `Windows signing secret for … is missing` | One of the six secrets isn't set, or is misspelt |
| `AZURE_SIGNING_ENDPOINT should look like …` | The endpoint is the portal URL or has a path; use just `https://<region>.codesigning.azure.net` |
| `403 Forbidden` from the signing tool | The app registration lacks **Artifact Signing Certificate Profile Signer** on the account, or the role was added minutes ago (it can take a while to apply) |
| `401` / `AADSTS7000215` | The client secret is wrong or has expired; make a new one (step 5) and update `AZURE_CLIENT_SECRET` |
| `… is not validly signed` from the check step | The sign command didn't run on that file; open the Build log and search for `signCommand` |
| SmartScreen still warns on a signed installer | Normal for a while; see [What to expect](#what-to-expect). Right-click the file → **Properties → Digital Signatures** to confirm it's signed |

To turn signing off again, delete `AZURE_CLIENT_SECRET` (the step keys off that one). To stop paying, delete the
Artifact Signing account in the Azure portal; files already signed stay valid because they're timestamped.
