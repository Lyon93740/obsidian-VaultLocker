# VaultLocker「黑曜石护卫师」

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> 给整个 Obsidian 库加一层「系统级锁屏」：启动时全屏 iOS 风格密码盘，六位数字正确才放行；错误 5 次自动关闭窗口，防暴力破解。

## 功能特性

- **启动拦截** - 打开 Vault 时立即显示锁屏，输入正确密码才能访问
- **iOS 风格界面** - 圆形数字按钮 + 密码圆点显示，支持物理键盘输入
- **安全加密** - 使用 PBKDF2-SHA256 算法（100,000 次迭代），密码加密存储
- **防暴力破解** - 连续错误 5 次自动关闭应用并锁定 10 分钟
- **忘记密码** - 支持安全问题验证，忘记密码时可重置
- **输入干扰** - 错误 3 次后数字按钮位置随机打乱
- **自动锁定** - 可选：失去焦点 N 分钟后自动锁定
- **主题适配** - 完美适配 Obsidian 亮色/暗色主题
- **跨平台** - 使用 Web Crypto API，桌面和移动端都支持

## 安装

### 方法一：手动安装（推荐）

1. 下载最新版本的 `main.js`、`manifest.json` 和 `styles.css`
2. 在 Vault 的 `.obsidian/plugins/` 目录下创建 `vault-locker` 文件夹
3. 将下载的文件复制到该文件夹
4. 重启 Obsidian，在设置中启用插件

### 方法二：开发者安装

```bash
# 克隆仓库到插件目录
cd /path/to/your/vault/.obsidian/plugins
git clone https://github.com/Lyon93740/obsidian-VaultLocker vault-locker
cd vault-locker

# 安装依赖
npm install

# 构建插件
npm run build
```

### 方法三：Github安装
在GitHub下载最新zip安装包解压安装


## 快速开始

### 首次使用

1. 启用插件后，会自动弹出密码设置界面
2. 输入 6 位数字密码（例如：123456）
3. 再次输入确认密码
4. 设置成功后即可正常使用

### 日常使用

- 每次打开 Vault 时会显示锁屏界面
- 输入 6 位密码解锁
- 支持数字键盘和物理键盘输入
- 按 Backspace 删除，Enter 提交

### 锁定 Vault

使用命令面板（Ctrl/Cmd + P）：
- `Lock Vault` - 立即锁定 Vault
- `Change Password` - 修改密码

## 设置选项

| 选项 | 说明 |
|------|------|
| **修改密码** | 需要输入当前密码验证后才能设置新密码 |
| **自动锁定** | 失去窗口焦点后自动锁定 |
| **自动锁定时间** | 失去焦点后多少分钟自动锁定（1-30 分钟） |
| **安全问题** | 设置安全问题和答案，用于忘记密码时验证身份 |

## 安全说明

### 密码存储

- 使用 **PBKDF2-SHA256** 算法加密
- **100,000 次迭代** + 随机 16 字节 salt
- 只存储哈希值，永不存储明文密码
- 数据保存在 `.obsidian/plugins/vault-locker/data.json`

### 防暴力破解

- 连续输错 5 次自动关闭应用
- 锁定 10 分钟后才能再次尝试
- 错误 3 次后数字按钮位置随机打乱

### 重要提示

**忘记密码时的恢复方法：**

1. **使用安全问题**（推荐）

   - 点击锁屏界面的“忘记密码”按钮
   - 输入安全问题的答案
   - 验证成功后可设置新密码

2. **删除数据文件**（最后手段）

```bash
# 1. 关闭 Obsidian
# 2. 删除数据文件
rm .obsidian/plugins/vault-locker/data.json
# 3. 重启 Obsidian，重新设置密码
```

## 开发

### 开发环境设置

```bash
# 安装依赖
npm install

# 启动开发模式（自动编译）
npm run dev

# 构建生产版本
npm run build
```

### 技术栈

- **TypeScript** - 类型安全的 JavaScript
- **Obsidian API** - 官方插件 API
- **Web Crypto API** - 跨平台加密（SubtleCrypto）
- **esbuild** - 快速构建工具

## 更新日志

### v1.1.0 (2026-01-13)

- **新增忘记密码功能** - 支持安全问题验证，可重置密码
- **彻底修复锁屏被关闭bug** - 覆盖 close() 方法，三重防护
- **优化布局** - 删除滚动机制，内容居中显示
- **移除锁图标** - 简化界面，提升美观度

### v1.0.0 (2026-01-13)

- **初始版本发布**
- **iOS 风格锁屏界面**
- **PBKDF2-SHA256 密码加密**
- **防暴力破解机制**
- **完全跨平台支持**

## 贡献

欢迎提交 Issue 和 Pull Request！

## 许可证

[MIT License](LICENSE)

## 致谢

灵感来源于 iOS 锁屏设计，使用 Obsidian 官方 API 实现。

---
**VaultLocker** - 给知识库加一把「硬锁」，用 Obsidian 官方 API 实现，桌面和移动端都能用.
