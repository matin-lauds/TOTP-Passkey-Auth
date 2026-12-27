# TOTP 与通行密钥认证

**简体中文** · [English](README.en.md)

为已有账户系统接入动态验证器、通行密钥和恢复码。项目提供两个可独立导入的 Node.js 服务端模块，并附带 [Agent Skill](totp-passkey-auth/SKILL.md)、[集成指南](totp-passkey-auth/references/runtime.md)和合成测试。

| 入口 | 模块负责 | 接入应用负责 |
| --- | --- | --- |
| [`totp-passkey-auth/totp`](totp-passkey-auth/assets/totp.cjs) | 生成种子与绑定 URI、加密种子、校验六位动态码、生成恢复码与账户绑定摘要 | 保护密钥、保存凭证、原子更新已用时间步、限制尝试次数 |
| [`totp-passkey-auth/passkey`](totp-passkey-auth/assets/passkey-adapter.mjs) | 调用 `@simplewebauthn/server` 生成 WebAuthn 选项，验证注册响应和登录断言 | 发起浏览器交互、保存并消费挑战、校验凭证归属、更新计数器、签发会话 |

## 安装与快速验证

需要 Node.js 22 或更高版本、npm 和服务端环境。在目标应用中运行以下命令。

```sh
npm install github:matin-lauds/TOTP-Passkey-Auth
```

也可以通过 `npm install /path/to/TOTP-Passkey-Auth` 安装本地副本。若直接在本仓库运行示例，请先在根目录执行 `npm ci`。CommonJS 可通过 `require('totp-passkey-auth/totp')` 加载动态码模块。

将以下代码保存为 `demo.mjs`，执行 `node demo.mjs`。示例用临时随机种子和固定测试时间验证同一时间步只能接受一次，再生成登录选项。全程无需数据库、浏览器或真实凭证。

```js
import totp from 'totp-passkey-auth/totp'
import { createPasskeyAdapter } from 'totp-passkey-auth/passkey'

const nowMs = 1_800_000_000_000
const seed = totp.generateSeed()
const code = totp.hotp(seed, Math.floor(nowMs / 30_000))
const input = { seed, code, nowMs, window: 0 }
const first = totp.verifyTotp({ ...input, lastStep: -1 })
if (!first.valid) throw new Error('Unexpected test result')
const replay = totp.verifyTotp({ ...input, lastStep: first.step })
console.log(first.valid, first.step, replay.valid)

const passkeys = createPasskeyAdapter({
  rpID: 'example.test',
  rpName: 'Example App',
  origins: ['https://example.test']
})
const options = await passkeys.authenticationOptions()
console.log(options.rpId, options.userVerification, Boolean(options.challenge))
```

预期输出如下。

```text
true 60000000 false
example.test required true
```

第一行表示首次验证通过，传入已接受的时间步后，相同验证码被拒绝。第二行表示已生成要求用户验证的登录挑战，尚未完成通行密钥登录。示例中的 `hotp` 用于生成测试输入。实际登录时请使用用户提交的六位字符串、服务端当前时间和数据库中的 `lastStep`。

## 动态验证器

### 绑定与校验

1. 用户完成近期身份核验后，调用 `generateSeed()` 生成 20 字节随机种子的 Base32 表示。`otpAuthUri({ seed, issuer, account })` 返回绑定 URI。在授权的绑定页本地生成二维码，避免将 URI 发送给外部服务。
2. 使用 `encryptSeed(seed, key, context)` 加密待绑定种子。密钥为服务端专用的 32 字节 `Buffer`，上下文应稳定且能区分账户和凭证。将待绑定记录限制在本次会话、用途与有效期内。
3. 用同一密钥与上下文调用 `decryptSeed(envelope, key, context)`。返回 `null` 时停止验证。通过 `verifyTotp({ seed, code, lastStep })` 核实首次验证码后，再原子激活凭证并保存已使用的时间步。
4. 后续验证只在 `valid` 为 `true` 且数据库按条件更新恰好一行后授予相应权限。更新条件同时匹配账户、有效凭证及更早的 `lastStep`。并发请求未能更新时，要求新的验证码。

模块使用 HMAC-SHA1、六位数字和 30 秒时间步。`window` 默认为 1，允许相邻时间步。设为 0 时只接受当前时间步。首次验证可用 `lastStep: -1`。保留前导零。另有 `encodeBase32`、`decodeBase32` 和 `hotp` 等基础函数。详见[动态码规范](totp-passkey-auth/references/totp.md)。

### 验证结果与处置

| 结果 | 含义与处理 |
| --- | --- |
| `{ valid: true, step }` | 匹配到了尚未使用的时间步。由应用完成并发条件写入。 |
| `{ valid: false }` | 检查输入格式、时钟偏差、可接受窗口和已用时间步。对外使用统一失败提示并限流。 |
| 解密返回 `null` | 检查密钥版本、凭证上下文和密文完整性。避免记录密钥、种子或绑定 URI。 |
| WebAuthn 验证抛出异常 | 本次验证失败。拒绝创建会话，重试时生成新挑战。 |

## 通行密钥

在可信配置中指定依赖方标识 `rpID`、显示名称 `rpName` 和精确的 HTTPS 来源列表 `origins`。示例域名仅供测试。`rpID` 使用域名，来源需包含协议和必要的端口。适配器仅对 `localhost` 接受 HTTP 本地开发来源。

| 流程 | 方法 | 需要持久化或核验的内容 |
| --- | --- | --- |
| 发起注册 | `registrationOptions({ userHandle, userName, displayName })` | `userHandle` 为稳定的 1–64 字节 `Uint8Array`。保存与账户、会话、用途和有效期绑定的挑战。 |
| 验证注册 | `verifyRegistration(response, expectedChallenge)` | 原子领取未使用的服务端挑战。成功后从 `registrationInfo.credential` 保存 ID、公钥及计数器，绑定到已验证账户。 |
| 发起登录 | `authenticationOptions(allowCredentials)` | 可发现凭证登录时可省略参数。限定账户时仅传入该账户已启用的凭证描述符。 |
| 验证登录 | `verifyAuthentication(response, expectedChallenge, credential)` | 按 ID 查找仍有效的凭证，核对账户归属并消费挑战。成功后持久化 `authenticationInfo.newCounter` 和相关元数据。 |

四个方法均为异步方法。注册要求可发现凭证，注册和登录均要求用户验证。浏览器负责与认证器交互，服务端接收凭证响应，无需接收私钥或生物识别数据。应用应在凭证更新成功并满足额外验证要求后才发放相应会话权限。详见 [WebAuthn 接入指南](totp-passkey-auth/references/passkeys.md)。

## 恢复与凭证生命周期

- `generateRecoveryCodes()` 默认生成 8 个恢复码，每个含 16 个随机字符，分组显示。仅在签发时向本人展示一次。
- 用独立密钥调用 `hashRecoveryCode(owner, raw, key)`，保存与账户绑定的摘要。格式无效时返回 `null`。使用恢复码时按账户核对，并在事务中标记为已用。
- 恢复会话应短时有效，仅允许必要的恢复操作。更换凭证成功后撤销旧凭证、旧恢复码及相关会话证明，通知账户所有者。替换失败时保留可用的验证方式。
- 由服务端统一实施凭证访问限制、登录限流和敏感操作复核。禁止把真实密钥提交到仓库，或将原始验证码、恢复码和种子写进日志。

详见[凭证存储、恢复与会话控制](totp-passkey-auth/references/lifecycle.md)。

## 在编程助手中使用

在目标项目根目录按所在环境选择一组命令，安装 [Agent Skill](totp-passkey-auth/SKILL.md)。已有本地副本可跳过克隆，按实际位置调整复制路径。

**Bash**

```bash
git clone https://github.com/matin-lauds/TOTP-Passkey-Auth.git
mkdir -p .agents/skills
cp -R TOTP-Passkey-Auth/totp-passkey-auth .agents/skills/
```

**PowerShell**

```powershell
git clone https://github.com/matin-lauds/TOTP-Passkey-Auth.git
New-Item -ItemType Directory -Force .agents/skills | Out-Null
Copy-Item -Recurse TOTP-Passkey-Auth/totp-passkey-auth .agents/skills/
```

安装后应能找到 `.agents/skills/totp-passkey-auth/SKILL.md`。如需跨项目使用，将同一内层目录复制到 `~/.agents/skills/`。其他兼容的编程助手也可以导入该目录。在 Codex 中可以这样调用。

> $totp-passkey-auth 复用现有账户与会话系统，审查动态验证器及通行密钥注册流程，补充并发重放、挑战过期、撤销凭证和恢复失败的测试。

## 运行测试

在仓库根目录运行以下命令。

```sh
npm ci
npm test
```

[动态码测试](totp-passkey-auth/assets/totp.test.cjs)与[通行密钥测试](totp-passkey-auth/assets/passkey-adapter.test.mjs)共 5 项，覆盖 RFC 派生值、时间步重放、加密上下文与篡改检测、账户绑定的恢复码摘要、模拟 ES256 注册与断言，以及错误的挑战、来源、签名和依赖方配置。请按[验证清单](totp-passkey-auth/references/verification.md)另行测试真实浏览器、认证器、事务竞争与会话授权。

## 标准与依赖

- [RFC 4226 · HOTP](https://datatracker.ietf.org/doc/html/rfc4226)
- [RFC 6238 · TOTP](https://datatracker.ietf.org/doc/html/rfc6238)
- [W3C Web Authentication](https://www.w3.org/TR/webauthn-3/)
- [SimpleWebAuthn Server](https://simplewebauthn.dev/docs/packages/server)

## 许可证

[MIT](LICENSE)。第三方依赖遵循各自的许可证。
