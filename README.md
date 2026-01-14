# RWKV Parallel Tone Converter

![项目效果图](https://raw.githubusercontent.com/xun082/md/main/blogs.images2e3b39394361426b32311f563bfb8089.png)

React + Rsbuild 项目，实现并行语气转换功能。输入一段文本，AI 将同时生成多种不同风格和语气的表达方式，包括职场、生活、方言、文学、网络等 60+ 种风格。

## ✨ 功能特性

- 🚀 并行生成：一次性生成多种语气转换，提高效率
- 🎨 60+ 种风格：涵盖职场、生活、方言、文学、网络等多种场景
- ⚙️ 自定义 Prompt：支持编辑和保存每个风格的 prompt 模板
- 💾 配置持久化：自定义配置自动保存到本地存储
- 🎯 现代化 UI：精美的渐变设计，流畅的交互体验

## 🚀 开发

```bash
# 安装依赖
npm install
# 或
pnpm install
# 或
yarn install

# 启动开发服务 (http://localhost:5173)
npm run dev
# 或
pnpm dev
# 或
yarn dev
```

## 🧱 构建与预览

```bash
# 构建生产版本
npm run build
# 或
pnpm build
# 或
yarn build

# 本地预览生产版本
npm run preview
# 或
pnpm preview
# 或
yarn preview
```

构建产物默认在 `dist/` 目录。

## 🐳 Docker 部署

### 构建镜像

```bash
docker build -t rwkv-parallel-tone .
```

### 运行容器

```bash
docker run -p 5173:5173 rwkv-parallel-tone
```

或使用 docker-compose 运行：

```bash
docker compose up --build -d
```

访问：[http://localhost:5173](http://localhost:5173)

## ⚙️ API 配置

### 方式一：使用环境变量（推荐）

项目根目录下的 `.env` 文件已包含默认的 API 配置：

```bash
# RWKV API 服务地址
PUBLIC_RWKV_API_URL=http://192.168.0.12:8000/v1/chat/completions

# RWKV API 认证密码
PUBLIC_RWKV_PASSWORD=rwkv7_7.2b_webgen
```

你可以根据自己的实际 API 地址和密码修改此文件。修改后，请重启开发服务器，环境变量会自动生效。

> ⚠️ 注意：
>
> - 所有以 `PUBLIC_` 开头的环境变量会自动注入到客户端代码中
> - `.env` 文件会被提交到版本库，请确保不包含敏感的生产环境配置
> - 修改环境变量后需要重启开发服务器才能生效

## 📝 Prompt 模板自定义

1. 点击右上角的设置按钮（⚙️）打开 Prompt 编辑界面
2. 可以编辑每个风格的完整 prompt 模板
3. 使用 `${{input}}` 作为用户输入的占位符
4. 修改后的配置会自动保存到浏览器本地存储

示例 prompt 模板格式：

```
请将以下内容改写为面向老板的正式、礼貌版本：
- 使用敬语
- 语气稳重
- 保持专业和正式

重要约束：
1. 只改写用户输入的内容，保持原意和核心信息不变
2. 不要扩展内容，不要添加建议、问候或多余的话

User: ${{input}}

Assistant: <think>
</think>
```

## 🔧 技术栈

- React 19 - UI 框架
- TypeScript - 类型安全
- Rsbuild - 构建工具
- Tailwind CSS 4 - 样式框架
- Lucide React - 图标库
- Class Variance Authority - 组件变体管理

## 📦 项目结构

```
rwkv-parallel-tone/
├── src/
│   ├── App.tsx          # 主应用组件
│   ├── main.tsx         # 应用入口
│   ├── index.css        # 全局样式
│   └── utils/
│       └── index.ts     # 工具函数和风格配置
├── public/              # 静态资源
├── dist/                # 构建输出目录
├── rsbuild.config.ts    # Rsbuild 配置
├── tsconfig.json        # TypeScript 配置
├── Dockerfile           # Docker 镜像配置
├── docker-compose.yml   # Docker Compose 配置
└── package.json         # 项目依赖
```

## 🔗 相关项目

后端项目仓库地址：
👉 [RWKV Lightning（GitHub）](https://github.com/RWKV-Vibe/rwkv_lightning)

你可以在该仓库中找到后端服务的安装与运行说明，用于搭建与前端交互的 RWKV API 服务。

## 📄 许可证

本项目为私有项目。

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！
