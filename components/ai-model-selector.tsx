"use client";

import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getAIModelConfigList, type AIModelConfigSafe } from "@/app/ai-config-actions";

type Props = {
  value: string | null;
  onChange: (configId: string | null) => void;
  placeholder?: string;
  id?: string;
};

/** 模型选择器，数据来自服务端数据库 */
export function AIModelSelector({ value, onChange, placeholder = "选择 AI 模型", id }: Props) {
  const [configs, setConfigs] = useState<AIModelConfigSafe[]>([]);

  useEffect(() => {
    getAIModelConfigList().then(setConfigs);
  }, []);

  useEffect(() => {
    if (configs.length > 0 && !value) {
      const def = configs.find((c) => c.isDefault) ?? configs[0];
      if (def) onChange(def.id);
    }
  }, [configs, value, onChange]);

  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1 text-muted-foreground" title="切换使用的 AI 模型">
        <FlaskConical className="size-3.5" />
      </span>
      <Select
        value={value || "__none__"}
        onValueChange={(id) => {
          if (id === "__none__") {
            onChange(null);
            return;
          }
          onChange(id);
        }}
      >
        <SelectTrigger id={id} className="w-[220px]" size="sm">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {configs.length === 0 ? (
            <SelectItem value="__none__" disabled>
              请先在设置中添加模型
            </SelectItem>
          ) : (
            configs.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.alias} {c.isDefault ? "（默认）" : ""}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    </div>
  );
}
