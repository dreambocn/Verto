// 服务配置界面（Config.jsx）的桶文件，只给设置窗口用。
//
// 不要把它挂回各服务的 index.jsx。那样 `import * as services from '../../services/recognize'`
// 会把所有服务的设置表单和它们的依赖（ollama SDK、whatwg-fetch、react-textarea-autosize 等）
// 一起拖进翻译/识别窗口——那两个窗口只需要 translate()/recognize()、Language 和 info。
//
// 导出名必须与 index.jsx 的注册键一致（识别类里键名和目录名大多不同，例如
// baidu_ocr 对应 ./baidu），调用方拿到的 serviceName 来自 getServiceName()，是注册键。
// src/services/configs.test.js 会校验两边键集合相同。
export * as system from './system/Config';
export * as tesseract from './tesseract/Config';
export * as baidu_ocr from './baidu/Config';
export * as baidu_accurate_ocr from './baidu_accurate/Config';
export * as baidu_img_ocr from './baidu_img/Config';
export * as iflytek_ocr from './iflytek/Config';
export * as iflytek_intsig_ocr from './iflytek_intsig/Config';
export * as iflytek_latex_ocr from './iflytek_latex/Config';
export * as simple_latex_ocr from './simple_latex/Config';
export * as tencent_ocr from './tencent/Config';
export * as tencent_accurate_ocr from './tencent_accurate/Config';
export * as tencent_img_ocr from './tencent_img/Config';
export * as volcengine_ocr from './volcengine/Config';
export * as volcengine_multi_lang_ocr from './volcengine_multi_lang/Config';
export * as qrcode from './qrcode/Config';
