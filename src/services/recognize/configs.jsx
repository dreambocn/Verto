// 服务配置界面（Config.jsx）的桶文件，只给设置窗口用。
//
// 不要把它挂回各服务的 index.jsx。那样 `import * as services from '../../services/translate'`
// 会把 21 个服务的设置表单和它们的依赖（ollama SDK、whatwg-fetch、react-textarea-autosize 等）
// 一起拖进翻译/识别窗口——那两个窗口只需要 translate()/recognize()、Language 和 info。
export * as baidu_accurate from './baidu_accurate/Config';
export * as baidu_img from './baidu_img/Config';
export * as baidu from './baidu/Config';
export * as iflytek_intsig from './iflytek_intsig/Config';
export * as iflytek_latex from './iflytek_latex/Config';
export * as iflytek from './iflytek/Config';
export * as qrcode from './qrcode/Config';
export * as simple_latex from './simple_latex/Config';
export * as system from './system/Config';
export * as tencent_accurate from './tencent_accurate/Config';
export * as tencent_img from './tencent_img/Config';
export * as tencent from './tencent/Config';
export * as tesseract from './tesseract/Config';
export * as volcengine_multi_lang from './volcengine_multi_lang/Config';
export * as volcengine from './volcengine/Config';
