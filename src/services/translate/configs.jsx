// 服务配置界面（Config.jsx）的桶文件，只给设置窗口用。
//
// 不要把它挂回各服务的 index.jsx。那样 `import * as services from '../../services/translate'`
// 会把 21 个服务的设置表单和它们的依赖（ollama SDK、whatwg-fetch、react-textarea-autosize 等）
// 一起拖进翻译/识别窗口——那两个窗口只需要 translate()/recognize()、Language 和 info。
export * as alibaba from './alibaba/Config';
export * as baidu_field from './baidu_field/Config';
export * as baidu from './baidu/Config';
export * as bing_dict from './bing_dict/Config';
export * as bing from './bing/Config';
export * as caiyun from './caiyun/Config';
export * as cambridge_dict from './cambridge_dict/Config';
export * as chatglm from './chatglm/Config';
export * as deepl from './deepl/Config';
export * as ecdict from './ecdict/Config';
export * as geminipro from './geminipro/Config';
export * as google from './google/Config';
export * as lingva from './lingva/Config';
export * as niutrans from './niutrans/Config';
export * as ollama from './ollama/Config';
export * as openai from './openai/Config';
export * as tencent from './tencent/Config';
export * as transmart from './transmart/Config';
export * as volcengine from './volcengine/Config';
export * as yandex from './yandex/Config';
export * as youdao from './youdao/Config';
