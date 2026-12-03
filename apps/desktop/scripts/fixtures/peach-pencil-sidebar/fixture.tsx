import '../session-origin-sidebar/fixture';
import {createRoot} from 'react-dom/client';
import {Switch} from '../../../src/renderer/components/ui/switch';
import {useState} from 'react';
import {ChatBubble} from '../../../src/renderer/components/chat/ChatBubble';
import {ToolActivityDetails} from '../../../src/renderer/components/chat/ToolActivityRow';
import {SettingsSidebarNav} from '../../../src/renderer/components/settings/SettingsSidebarNav';
import type {SettingsTab} from '../../../src/renderer/lib/tabLabels';
import { themeService } from '../../../src/renderer/themes/theme-service';

// The upstream fixture supplies real session rows and mocked session data.
// Apply this local theme only when its normal appearance bootstrap has finished.
function SettingsSample(){
  const [tab,setTab]=useState<SettingsTab>('appearance');
  return <SettingsSidebarNav tabIds={['appearance','general']} activeTab={tab} onSelectTab={setTab}/>;
}
const observer = new MutationObserver(() => {
  if (document.documentElement.dataset.uiPageReady !== '1') return;
  observer.disconnect();
  const base = themeService.getCurrentTheme();
  if (!base) return;
  const tray=document.createElement('div');
  tray.style.cssText='position:fixed;right:24px;bottom:48px;display:flex;gap:16px;padding:12px';
  document.body.appendChild(tray);
  const settings=document.createElement('div');
  settings.style.cssText='position:fixed;right:24px;top:64px;width:208px';
  document.body.appendChild(settings);
  createRoot(settings).render(<SettingsSample/>);
  const chat=document.createElement('div');
  chat.id='peach-chat-sample';
  chat.style.cssText='position:fixed;right:20px;top:192px;width:292px;display:grid;gap:8px;padding:8px;background:var(--surface-page)';
  document.body.appendChild(chat);
  createRoot(chat).render(<><ChatBubble speaker="user" className="ml-auto">就用蜜桃粉吧。</ChatBubble><ChatBubble speaker="assistant">这是一条长一些的消息，换行之后，四个角仍保持原来的弧度。</ChatBubble><ChatBubble bare>普通回复保留留白。</ChatBubble><ToolActivityDetails output="预览已生成" empty=""/></>);
  createRoot(tray).render(<><Switch aria-label="测试关闭"/><Switch aria-label="测试开启" defaultChecked/></>);
  const dark = base.type === 'dark';
  themeService.applyTheme({
    ...base,
    id: dark ? '4b7d8f5592caeec44acbf155adabade0-local' : 'd92864b9fa92b515766d7a49ef9844d2-local',
    colors: { ...base.colors, surface: dark ? '#30302E' : '#FAF9F5' },
  });
});
observer.observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-ui-page-ready'],
});
