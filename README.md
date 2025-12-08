# 图书馆管理系统前端

基于 SoybeanAdmin 模板开发的图书馆管理系统前端项目。

## 项目简介

这是一个现代化的图书馆管理系统前端界面，基于 Vue3 和 SoybeanAdmin 模板开发。系统提供了图书馆管理所需的各种界面和功能模块，包括图书管理、用户管理、借阅记录、预约管理等核心功能。

## 技术栈

- Vue 3
- TypeScript
- Vite
- SoybeanAdmin 模板
- Ant Design Vue
- Vue Router
- Pinia 状态管理
- UnoCSS 原子化 CSS

## 主要功能模块

- 用户管理：用户信息维护、权限管理
- 图书管理：图书信息维护、分类管理
- 借阅管理：借阅记录、逾期管理
- 预约管理：预约记录、预约规则
- 统计分析：借阅统计、用户行为分析
- 系统设置：基础配置、权限配置

## 目录结构

```bash
├── public/              # 静态资源
├── src/                 # 源码目录
│ ├── api/               # 接口定义
│ ├── assets/            # 静态资源
│ ├── components/        # 组件库
│ ├── layouts/           # 布局组件
│ ├── router/            # 路由配置
│ ├── service/           # 网络请求
│ ├── store/             # 状态管理
│ ├── styles/            # 样式文件
│ ├── utils/             # 工具函数
│ ├── views/             # 页面视图
│ └── main.ts            # 入口文件
├── .env                 # 环境变量配置
├── package.json         # 项目配置
└── vite.config.ts       # Vite 配置
```

## 开发指南

### 安装依赖

```bash
pnpm install
```

### 本地开发

```bash
pnpm dev
```

### 构建生产环境

```bash
pnpm build
```

## 贡献指南

欢迎贡献代码，请遵循以下步骤：

1. Fork 项目
2. 创建新分支
3. 提交代码
4. 创建 Pull Request

## 许可证

本项目采用 MIT 许可证。