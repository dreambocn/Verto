import { lazy } from 'react';
import { Navigate } from 'react-router-dom';

import General from '../pages/General';

// 只有 General 静态引入 —— 设置窗口打开时落在这一页（'/' 重定向到 '/general'）。
// 其余按需加载：Service 页会连带拖进 @hello-pangea/dnd 和 39 份服务配置表单，
// History 页拖进整个 services/translate 桶，Backup 页拖进备份后端，
// 而这三样在停留在通用设置时一个都用不上。设置窗口的 chunk 又在 main.jsx 里被预取，
// 所以它们本来是压在启动路径上的。
const Translate = lazy(() => import('../pages/Translate'));
const Recognize = lazy(() => import('../pages/Recognize'));
const Service = lazy(() => import('../pages/Service'));
const History = lazy(() => import('../pages/History'));
const Hotkey = lazy(() => import('../pages/Hotkey'));
const Backup = lazy(() => import('../pages/Backup'));
const About = lazy(() => import('../pages/About'));

const routes = [
    {
        path: '/general',
        element: <General />,
    },
    {
        path: '/translate',
        element: <Translate />,
    },
    {
        path: '/recognize',
        element: <Recognize />,
    },
    {
        path: '/hotkey',
        element: <Hotkey />,
    },
    {
        path: '/service',
        element: <Service />,
    },
    {
        path: '/history',
        element: <History />,
    },
    {
        path: '/backup',
        element: <Backup />,
    },
    {
        path: '/about',
        element: <About />,
    },
    {
        path: '/',
        element: <Navigate to='/general' />,
    },
];

export default routes;
