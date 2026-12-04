import { useRef } from 'react';
import { mountPage } from '../../ui-page/harness';
import { MessageNavRail } from '@/components/chat/MessageNavRail';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';

const entries = ['外观', '开关', '滑杆', '对话'].map((preview) => ({
  id: preview, preview, sender: {}, isOwn: true,
}));

function Controls() {
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <main data-ui-page-subject className="relative h-screen bg-background">
      <div ref={scrollRef} className="flex h-full items-center justify-center">
        <div className="grid w-64 gap-4">
          <Switch aria-label="桃子开关" />
          <Slider aria-label="滑杆" data-setting-id="appearance" defaultValue={[50]} />
        </div>
      </div>
      <MessageNavRail entries={entries} contentMaxWidth={120} scrollRef={scrollRef}
        bottomOffset={24} onJump={() => {}} />
    </main>
  );
}

void mountPage({ route: '/', render: () => <Controls /> });
