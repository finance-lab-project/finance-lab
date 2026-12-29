# Finance Lab

> [!NOTE]
> Development has moved to [finance-lab-project/product](https://github.com/finance-lab-project/product).
> See the [current documentation](https://finance-lab-project.github.io/docs/), [latest release](https://github.com/finance-lab-project/product/releases/latest) and [issue tracker](https://github.com/finance-lab-project/product/issues).

This repository preserves the original Finance Lab application and its early releases. The app lets you plan a monthly budget in rubles, review annual spending, track investments and measure progress toward financial independence. Its Russian-language interface works on desktop and mobile. The application uses Java 25, Spring Boot, Thymeleaf and SQLite.

[Try the v0.4.0 demo](#run-the-local-fixture) · [Early releases](#releases) · [Architecture decision](docs/implementation-approach.md)

![Finance Lab’s monthly Budget screen in Russian, showing the March 2027 demo budget and category spending.](docs/images/march-budget.png)

In [v0.4.0](https://github.com/finance-lab-project/finance-lab/releases/tag/v0.4.0), Budget carries category balances into the next month and handles the January rollover. Investments tracks month-end balances and credited income alongside Budget contributions. FIRE shows progress toward separate capital and monthly passive-income goals.

## Run the local fixture

Try the published v0.4.0 demo with JDK 25, curl, OpenSSL, shasum and a POSIX shell. The example creates a separate temporary directory and a fresh SQLite database. It runs with synthetic data and two disposable accounts.

```sh
demo_dir="$(mktemp -d)" && cd "$demo_dir" || exit 1
release_url="https://github.com/finance-lab-project/finance-lab/releases/download/v0.4.0"
curl -fLO "$release_url/finance-lab-0.4.0.jar" &&
  curl -fLO "$release_url/finance-lab-0.4.0.jar.sha256" &&
  shasum -a 256 -c finance-lab-0.4.0.jar.sha256 || exit 1
export BUDGET_DB="$demo_dir/demo.sqlite"
export BUDGET_OWNER_A_PASSWORD="$(openssl rand -hex 12)"
export BUDGET_OWNER_B_PASSWORD="$(openssl rand -hex 12)"
printf 'owner-a password: %s\n' "$BUDGET_OWNER_A_PASSWORD"
java --enable-native-access=ALL-UNNAMED -jar finance-lab-0.4.0.jar --spring.profiles.active=demo
```

Open [the local budget](http://127.0.0.1:8080/) and sign in as `owner-a` with the printed password. March 2027 opens with 50,000 ₽ of actual income, 10,000 ₽ of investment contributions and 6,000 ₽ spent on food. Choose **Редактировать** to change a figure, then **Сохранить** to see the updated month. Stop the app with Ctrl+C. For a source build, empty budget or two-device walkthrough, see the [fixture guide](docs/budget-pilot-guide.md#run-the-local-fixture).

## Contributing

Start with the [contributor guide](https://finance-lab-project.github.io/docs/contribute/). Use the [repository map](https://finance-lab-project.github.io/docs/engineering/#repository-ownership) to find where to submit your pull request.

To reproduce the original application, follow the [source build and local run instructions](docs/budget-pilot-guide.md#run-the-local-fixture) with JDK 25 and Maven 3.9 or newer.

Finance Lab source and documentation are licensed under the [MIT License](LICENSE) (SPDX `MIT`). Retain applicable copyright, license and attribution notices for third-party components, including those carried in dependency JARs. If your change adds third-party code, assets or data, document the source and applicable terms and include any required notices. See the existing [Moscow Exchange](docs/moex-instrument-source.md) and [Sber](docs/sber-retail-savings-source.md) source assessments.

Report suspected vulnerabilities privately using the instructions in [SECURITY.md](SECURITY.md).

### Hosted acceptance checks

The [Build and tests workflow](https://github.com/finance-lab-project/finance-lab/actions/workflows/verify.yml) documents how this repository was tested. Its `verify` job runs Maven verification with the versions in the POM. It checks the packaged runtime dependencies against the original Maven JARs and records their notice files. It starts the built JAR with the `fixture` profile and a fresh temporary database, signs in with both disposable accounts, and checks their empty budgets. The job also runs the Node tests in `src/test/js` and starts the seeded demo separately for `src/test/browser` and, when present, `src/test/lighthouse`. Browser tests can reuse `demoPage` and `signIn` from `src/test/browser/fixture.cjs`. If Maven Central, loopback sockets or Chromium are unavailable locally, use the workflow results for the tested revision.

## Documentation

The [wiki](https://github.com/finance-lab-project/finance-lab/wiki) and the guides below describe the original application.

- [Budget scope](docs/product-scope.md) and [monthly workflow with examples](docs/budget-v1-user-journey.md)
- [Workbook acceptance map](docs/workbook-acceptance-map.md)
- [Screen designs](docs/budget-v1-screen-sketches.md) and [prototype walkthrough](docs/budget-v1-prototype-review.md)
- [Implementation decision](docs/implementation-approach.md) and [sprint review workflow](ops/agents/README.md)

## Releases

This repository hosts [v0.1.0 and v0.4.0](https://github.com/finance-lab-project/finance-lab/releases). Find [v0.5.0 in backend](https://github.com/finance-lab-project/backend/releases/tag/v0.5.0) and [subsequent releases in product](https://github.com/finance-lab-project/product/releases).

The [original weekly release procedure](docs/budget-pilot-guide.md#releases) covers the Saturday backup, deployment verification and recovery. The [v0.4.0 delivery baseline](https://github.com/finance-lab-project/finance-lab/issues/63) records how long the six shipped features took to reach production.

## Run the private pilot

The [original private pilot runbook](docs/private-pilot.md) covers owner sign-in, the persistent database and the systemd service. The [backup procedure](docs/sqlite-backup.md) covers the weekly SQLite backup.

<a id="issue-9-verification--14-november-2026"></a>

[November 2026 phone, browser and persistence checks](docs/budget-pilot-guide.md#issue-9-verification--14-november-2026)

## Development layout

The [repository decision](docs/repository-boundaries.md) records the plan to move the React frontend and Budget API into separate repositories.
