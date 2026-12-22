# Trying PARITY

1. **You need Jira Service Management.** The free plan works. You also need to be an administrator of the site.
2. **Install the app:** https://developer.atlassian.com/console/install/fffd985e-d34c-4f04-ad57-103ad9ef8cb6?signature=AYABeGR3N7TJRRFab1u5s9FhcVoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBj7UhzwM4ZUS5bYhaCb0AcwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNJGk8czTmM9Mb6dlQIBEIA7DIwOsg8fTNt1%2BKVEs32gdK0jt1GlktGYM%2BslO9jvoDtzaxhLmjDDcDd4XQSj8ptymOzQJgrI3%2BB8yzwAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHMZJk9oL%2B9BrYfaIziFHcmAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMWWUNkgIENyQwoyYXAgEQgDuIVS9l4iq3xTcc85ITPWQV5KAhiRWfgI198UeTAQ8fC3%2FelAEHeMj7V5lxDwLbDL6JxjKM1klHEf3FXwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdzqOJct2L5UWY0mlNHdIMkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwfnsyiOvbiM5p%2BcwkCARCAO56WCsbBlRKvLWzxX4ZqgNJ4zctblYH2VOKQDBemzkIEDXUR%2FFNtbiR8pjJPFl%2FcUe4sBN4e0alJPtuZAgAAAAAMAAAQAAAAAAAAAAAAAAAAABgU4%2FJTU%2FU70DEV7%2B99m%2Ff%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKyXtbiJFN12wAAWZXK7MdJkZoB0tKKj97OePUeMiFa4T%2Fw%2B497HHlbd3LKhBikjJMZZXgDu06qU6zuM4Nz%2FC51oRk%3D&product=jira
3. **Open PARITY.** In Jira's left sidebar, open **Apps** and choose **PARITY**.
   - **Backup:** open this address, with your site's name in place of `<your-site>`: `https://<your-site>.atlassian.net/jira/apps/fffd985e-d34c-4f04-ad57-103ad9ef8cb6/27134ccf-23a2-4c67-962d-50e1a038fc92`
4. **Load the demo.** Open the **Setup** tab and press **Load the demo**. It creates a service project named "PARITY Pay Transparency", with a PARITY page inside it, and four requests. All people and amounts are synthetic.
   - **Note:** if you reset the demo twice within a minute, PARITY may say "Too many setup changes in one minute. Wait one minute, then press the button again." If that happens, open **Representatives** and check that your team is still chosen. If not, choose it again.
5. **Choose the workers' representatives** in the **Representatives** tab. To use an Atlassian team (Teamwork Graph):
   - An organization admin must approve the app's Teamwork Graph scopes.
   - The list shows the teams you are in and the teams linked to the PARITY space. For any other team, paste the link to the team's page.
6. **No team?** Skip step 5. When you approve an answer for the representatives, press **Use sample representatives (synthetic)**.

**See it in 5 minutes** (the numbers are right on a new site)

1. **Attack demo:** two harmless averages reveal Maria's salary.
2. **Requests, PARITY-1:** the same case on a real Jira request. It is BLOCKED, with the proof.
3. **Try to get around it:** open PARITY-2 in Jira and move it to Done. Jira refuses.
4. **PARITY-1 again:** give the averages to the workers' representatives. With an Atlassian team, the members are read from Teamwork Graph. No team? Use the sample representatives.
5. **PARITY-3:** only 2 women in the group. Approve the broader group, send it, and read the reply on the request.
6. **PARITY-4:** a safe request. Approve the exact averages.
7. **Ledger:** press "Verify ledger", then "Test tamper check".

**Before you uninstall:** Setup, then "Remove the demo". Otherwise Jira keeps the check and blocks requests in this project from being closed.

**Want to see Teamwork Graph? Make a small team first:**

1. In Atlassian's navigation, open **Teams** and choose **Create team**. Give it a name and at least one member ([Atlassian's guide](https://support.atlassian.com/platform-experiences/docs/start-an-atlassian-team/)).
2. Open the team's page and copy its address. It contains `/team/` followed by a long ID.
3. In PARITY, open **Representatives**. If your team is in the list, choose it and press **Use this team**. If not, open **Team not in the list, or Teamwork Graph unavailable?**, paste the address and press **Use the team from this link**.

**Deadlines:** Jira's own SLA box on a request may show a different date. That is the service project template's default SLA. PARITY's deadline, shown in the PARITY panel, is the legal one.

**Permissions:** PARITY asks for `manage:jira-configuration` to create the service project and attach the firewall check to the Done transition during demo setup.

What PARITY does not do is listed in [LIMITS.md](LIMITS.md).

**Speed at scale:** see [Scale (measured)](LIMITS.md#scale-measured) in LIMITS.md. To rerun the benchmark: `node bench/scale.ts` (took about 1.5 hours on our laptop; needs Node 24 and Python 3, and overwrites `bench/results.json`).
