// 服务配置界面（Config.jsx）的桶文件，只给设置窗口用。
//
// 不要把它挂回各服务的 index.jsx。那样 `import * as services from '../../services/collection'`
// 会把所有服务的设置表单和它们的依赖（ollama SDK、whatwg-fetch、react-textarea-autosize 等）
// 一起拖进翻译/识别窗口——那两个窗口只需要 translate()/recognize()、Language 和 info。
//
// 导出名必须与 index.jsx 的注册键一致（识别类里键名和目录名大多不同，例如
// baidu_ocr 对应 ./baidu），调用方拿到的 serviceName 来自 getServiceName()，是注册键。
// src/services/configs.test.js 会校验两边键集合相同。
export * as anki from './anki/Config';
export * as eudic from './eudic/Config';
