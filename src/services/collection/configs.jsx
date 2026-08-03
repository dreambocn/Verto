// 服务配置界面（Config.jsx）的桶文件，只给设置窗口用。
//
// 不要把它挂回各服务的 index.jsx。那样 `import * as services from '../../services/translate'`
// 会把 21 个服务的设置表单和它们的依赖（ollama SDK、whatwg-fetch、react-textarea-autosize 等）
// 一起拖进翻译/识别窗口——那两个窗口只需要 translate()/recognize()、Language 和 info。
export * as anki from './anki/Config';
export * as eudic from './eudic/Config';
