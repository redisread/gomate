# Third-Party Notices

GoMate 使用的第三方依赖保留各自上游项目的版权与许可证。本文档是仓库中直接声明依赖的索引，不替代依赖包自带的 `LICENSE`、`NOTICE` 或其他法律声明。

## 发布内容中的依赖

下面的依赖由 GoMate 的 API、Web、共享应用层或原生模块直接声明，可能进入对应的构建产物或运行环境。传递依赖也受各自许可证约束，完整版本树以 `pnpm-lock.yaml` 和 `ext/gomate-native/Cargo.lock` 为准。

| 依赖 | 版本 | 许可证 | 上游项目 |
| --- | --- | --- | --- |
| `@better-auth/oauth-provider` | `1.7.31` | MIT | [better-auth](https://github.com/better-auth/better-auth) |
| `better-auth` | `1.7.31` | MIT | [better-auth](https://github.com/better-auth/better-auth) |
| `@hono/zod-openapi` | `1.6.3` | MIT | [honojs/middleware](https://github.com/honojs/middleware) |
| `hono` | `5.0.3` | MIT | [honojs/hono](https://github.com/honojs/hono) |
| `drizzle-orm` | `0.45.4` | Apache-2.0 | [drizzle-team/drizzle-orm](https://github.com/drizzle-team/drizzle-orm) |
| `zod` | `4.6.7` | MIT | [colinhacks/zod](https://github.com/colinhacks/zod) |
| `@winkfold/avatars` | `2.5.0` | MIT | [adityakodez/winkfold](https://github.com/adityakodez/winkfold) |
| `maplibre-gl` | `6.23.1` | BSD-3-Clause | [maplibre/maplibre-gl-js](https://github.com/maplibre/maplibre-gl-js) |
| `qrcode-generator` | `2.0.4` | MIT | [kazuhikoarase/qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) |
| `base64` | `0.22.1` | MIT / Apache-2.0 | [rust-base64](https://github.com/marshallpierce/rust-base64) |
| `nsh-core` | `0.11.1` | Apache-2.0 | [longbridge/nsh](https://github.com/longbridge/nsh) |
| `nsh-extra` | `0.11.0` | Apache-2.0 | [longbridge/nsh](https://github.com/longbridge/nsh) |
| `rusqlite` | `0.44.0` | MIT | [rusqlite/rusqlite](https://github.com/rusqlite/rusqlite) |
| `serde_json` | `1.0.157` | MIT / Apache-2.0 | [serde-rs/json](https://github.com/serde-rs/json) |
| `security-framework` | `3.7.0` | MIT / Apache-2.0 | [rust-security-framework](https://github.com/kornelski/rust-security-framework) |
| `block2` | `0.6.2` | MIT | [madsmtm/objc2](https://github.com/madsmtm/objc2) |
| `dispatch2` | `0.3.1` | Zlib / Apache-2.0 / MIT | [madsmtm/objc2](https://github.com/madsmtm/objc2) |
| `objc2` | `0.6.5` | Zlib / Apache-2.0 / MIT | [madsmtm/objc2](https://github.com/madsmtm/objc2) |
| `objc2-foundation` | `0.3.2` | MIT | [madsmtm/objc2](https://github.com/madsmtm/objc2) |
| `objc2-photos` | `0.3.2` | Zlib / Apache-2.0 / MIT | [madsmtm/objc2](https://github.com/madsmtm/objc2) |
| `objc2-ui-kit` | `0.3.2` | Zlib / Apache-2.0 / MIT | [madsmtm/objc2](https://github.com/madsmtm/objc2) |
| `windows-sys` | `0.101` | MIT / Apache-2.0 | [microsoft/windows-rs](https://github.com/microsoft/windows-rs) |
| `keyring-core` | `1` | MIT / Apache-2.0 | [open-source-cooperative/keyring-core](https://github.com/open-source-cooperative/keyring-core) |
| `android-native-keyring-store` | `2` | MIT / Apache-2.0 | [open-source-cooperative/android-native-keyring-store](https://github.com/open-source-cooperative/android-native-keyring-store) |
| `ndk-context` | `0.1.1` | MIT / Apache-2.0 | [rust-windowing/android-ndk-rs](https://github.com/rust-windowing/android-ndk-rs) |
| `nsh-platform-android` | `0.11.1` | Apache-2.0 | [longbridge/nsh](https://github.com/longbridge/nsh) |

`security-framework`、`objc2-*`、`windows-sys`、`keyring-core`、`android-native-keyring-store` 和 `nsh-platform-android` 只在对应平台构建时启用。许可证版本以上游包和当前锁文件为准。

## 开发与构建依赖

下面的依赖用于开发、测试、类型检查、格式化或构建，不属于 GoMate 的产品功能代码。它们仍然受各自许可证约束。

| 依赖 | 版本 | 许可证 | 上游项目 |
| --- | --- | --- | --- |
| `@cloudflare/vitest-plugin` | `1.13.0` | MIT | [cloudflare/workers-sdk](https://github.com/cloudflare/workers-sdk) |
| `@cloudflare/workers-types` | `5.20261217.1` | MIT / Apache-2.0 | [cloudflare/workerd](https://github.com/cloudflare/workerd) |
| `@types/node` | `24.19.2` | MIT | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) |
| `dprint` | `0.60.1` | MIT | [dprint/dprint](https://github.com/dprint/dprint) |
| `esbuild` | `0.28.2` | MIT | [evanw/esbuild](https://github.com/evanw/esbuild) |
| `knip` | `5.88.1` | ISC | [webpro-nl/knip](https://github.com/webpro-nl/knip) |
| `lefthook` | `2.3.3` | MIT | [evilmartians/lefthook](https://github.com/evilmartians/lefthook) |
| `openapi-typescript` | `7.13.0` | MIT | [openapi-ts/openapi-typescript](https://github.com/openapi-ts/openapi-typescript) |
| `tsx` | `4.23.15` | MIT | [privatenumber/tsx](https://github.com/privatenumber/tsx) |
| `typescript` | `6.0.3` | Apache-2.0 | [microsoft/TypeScript](https://github.com/microsoft/TypeScript) |
| `turbo` | `2.11.17` | MIT | [vercel/turborepo](https://github.com/vercel/turborepo) |
| `vitest` | `5.0.5` | MIT | [vitest-dev/vitest](https://github.com/vitest-dev/vitest) |
| `wrangler` | `4.176.0` | MIT / Apache-2.0 | [cloudflare/workers-sdk](https://github.com/cloudflare/workers-sdk) |

## Vendored code

GoMate 当前没有在仓库中复制、修改或重新发布第三方源码，因此不维护 `third_party/` 目录。第三方依赖通过 npm、pnpm、Cargo 或 NSH 的包管理和锁文件获取。

如果未来将第三方源码、二进制 SDK、字体、图片或其他资源复制进仓库，应为对应内容记录来源、固定版本、修改情况、版权声明和许可证，并在本文件中增加条目。需要随源码分发的许可证全文或 `NOTICE` 文件应保存在与该依赖明确对应的位置。

## 维护

新增、删除或升级直接依赖时，应同步更新本文件，并检查依赖包是否带有新的版权声明、许可证或 `NOTICE` 文件。本文档不构成法律意见。
