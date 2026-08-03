// 服务配置界面（Config.jsx）的桶文件，只给设置窗口用。
//
// 不要把它挂回各服务的 index.jsx。那样 `import * as services from '../../services/translate'`
// 会把所有服务的设置表单和它们的依赖（ollama SDK、whatwg-fetch、react-textarea-autosize 等）
// 一起拖进翻译/识别窗口——那两个窗口只需要 translate()/recognize()、Language 和 info。
//
// 导出名必须与 index.jsx 的注册键一致（识别类里键名和目录名大多不同，例如
// baidu_ocr 对应 ./baidu），调用方拿到的 serviceName 来自 getServiceName()，是注册键。
// src/services/configs.test.js 会校验两边键集合相同。
export * as deepl from './deepl/Config';
export * as bing from './bing/Config';
export * as yandex from './yandex/Config';
export * as openai from './openai/Config';
export * as google from './google/Config';
export * as transmart from './transmart/Config';
export * as alibaba from './alibaba/Config';
export * as baidu from './baidu/Config';
export * as baidu_field from './baidu_field/Config';
export * as tencent from './tencent/Config';
export * as volcengine from './volcengine/Config';
export * as niutrans from './niutrans/Config';
export * as youdao from './youdao/Config';
export * as bing_dict from './bing_dict/Config';
export * as cambridge_dict from './cambridge_dict/Config';
export * as caiyun from './caiyun/Config';
export * as chatglm from './chatglm/Config';
export * as geminipro from './geminipro/Config';
export * as ollama from './ollama/Config';
export * as ecdict from './ecdict/Config';
export * as lingva from './lingva/Config';
