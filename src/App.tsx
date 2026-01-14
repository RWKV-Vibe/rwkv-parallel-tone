import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, Copy, CheckCircle2, Loader2, RefreshCw, Settings, X, RotateCcw } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { STYLE_CONFIGS, getMergedStyleConfigs, saveCustomPrompts, loadCustomPrompts, resetCustomPrompts, type StyleConfig } from './utils';

// 工具函数
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// API 配置
interface ApiConfig {
  apiUrl: string;
  password: string;
}

const DEFAULT_CONFIG: ApiConfig = {
  apiUrl: import.meta.env.PUBLIC_RWKV_API_URL as string,
  password: import.meta.env.PUBLIC_RWKV_PASSWORD as string,
};

const CONFIG_KEY = 'rwkv_api_config';

function getApiConfig(): ApiConfig {
  try {
    const stored = localStorage.getItem(CONFIG_KEY);
    if (stored) {
      const config = JSON.parse(stored);
      return {
        apiUrl: config.apiUrl || DEFAULT_CONFIG.apiUrl,
        password: config.password || DEFAULT_CONFIG.password,
      };
    }
  } catch (error) {
    console.error('Failed to load API config:', error);
  }
  return DEFAULT_CONFIG;
}

function generateStyleContents(userInput: string): string[] {
  const configs = getMergedStyleConfigs();
  return configs.map((config) => {
    // 如果 prompt 中包含 ${{input}}，则替换为实际的用户输入
    if (config.prompt.includes('${{input}}')) {
      return config.prompt.replace(/\$\{\{input\}\}/g, userInput);
    }
    // 否则使用旧的格式（兼容未修改的默认 prompt）
    return `${config.prompt}\n\nUser: ${userInput}\n\nAssistant: <think>\n</think>`;
  });
}

// 生成的结果类型
interface GeneratedResult {
  index: number;
  style: string;
  content: string;
  isComplete: boolean;
  color: string;
  icon: string;
}

// API 生成函数
async function generateMultipleStyles({
  userInput,
  signal,
  onUpdate,
}: {
  userInput: string;
  signal?: AbortSignal;
  onUpdate: (results: GeneratedResult[]) => void;
}) {
  const contents = generateStyleContents(userInput);
  const config = getApiConfig();

  const response = await fetch(config.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: '*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
    body: JSON.stringify({
      contents,
      max_tokens: 100,
      temperature: 0.95,
      top_k: 50,
      top_p: 0.9,
      pad_zero: true,
      alpha_presence: 1.0,
      alpha_frequency: 1.0,
      alpha_decay: 0.996,
      chunk_size: 128,
      stream: true,
      password: config.password,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`API 请求失败: ${response.status} ${response.statusText}`);
  }

  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  if (!reader) {
    throw new Error('无法读取响应流');
  }

  const configs = getMergedStyleConfigs();
  const initialResults: GeneratedResult[] = Array.from(
    { length: configs.length },
    (_, i) => ({
      index: i,
      style: configs[i].name,
      content: '',
      isComplete: false,
      color: configs[i].color,
      icon: configs[i].icon,
    }),
  );
  onUpdate(initialResults);

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        if (buffer.trim()) {
          const lines = buffer.split('\n');
          for (const line of lines) {
            const trimmedLine = line.trim();
            if (trimmedLine && trimmedLine.startsWith('data: ')) {
              const data = trimmedLine.slice(6);
              if (data !== '[DONE]') {
                try {
                  const json = JSON.parse(data);
                  if (json.choices && Array.isArray(json.choices)) {
                    const newResults = [...initialResults];
                    json.choices.forEach((choice: any) => {
                      const index = choice.index;
                      const deltaContent = choice.delta?.content || '';
                      if (deltaContent && newResults[index]) {
                        newResults[index] = {
                          ...newResults[index],
                          content: newResults[index].content + deltaContent,
                        };
                      }
                    });
                    Object.assign(initialResults, newResults);
                    onUpdate(newResults);
                  }
                } catch {
                  // 忽略解析错误
                }
              }
            }
          }
        }
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        if (trimmedLine.startsWith('data: ')) {
          const data = trimmedLine.slice(6);

          if (data === '[DONE]') {
            const completedResults = initialResults.map((result) => ({
              ...result,
              isComplete: true,
            }));
            Object.assign(initialResults, completedResults);
            onUpdate(completedResults);
            continue;
          }

          try {
            const json = JSON.parse(data);
            if (json.choices && Array.isArray(json.choices)) {
              const newResults = [...initialResults];
              json.choices.forEach((choice: any) => {
                const index = choice.index;
                const deltaContent = choice.delta?.content || '';
                if (deltaContent && deltaContent.trim() && newResults[index]) {
                  newResults[index] = {
                    ...newResults[index],
                    content: newResults[index].content + deltaContent,
                  };
                }
              });
              Object.assign(initialResults, newResults);
              onUpdate(newResults);
            }
          } catch (e) {
            if (data && data !== '[DONE]') {
              console.warn('解析 JSON 失败:', e, data);
            }
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
    const completedResults = initialResults.map((result) => ({
      ...result,
      isComplete: true,
    }));
    onUpdate(completedResults);
  }
}

// Button 组件
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 hover:scale-105',
  {
    variants: {
      variant: {
        default: 'bg-primary-500 text-white shadow-md hover:bg-primary-600 hover:shadow-lg',
        destructive: 'bg-red-500 text-white shadow-md hover:bg-red-600 hover:shadow-lg',
        outline: 'border-2 border-primary-500 bg-transparent text-primary-700 hover:bg-primary-50',
        secondary: 'bg-primary-200 text-primary-900 shadow-md hover:bg-primary-300',
        ghost: 'hover:bg-primary-100 text-primary-700',
        link: 'text-primary-600 underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-11 px-6 py-2',
        sm: 'h-9 rounded-lg px-4',
        lg: 'h-12 rounded-xl px-8',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = 'Button';

// Card 组件
const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'rounded-2xl border border-border bg-card text-card-foreground shadow-sm transition-all duration-200 hover:shadow-md',
        className,
      )}
      {...props}
    />
  ),
);
Card.displayName = 'Card';

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('p-6 pt-0', className)} {...props} />
  ),
);
CardContent.displayName = 'CardContent';

// Prompt 编辑界面组件
interface PromptEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void;
}

function PromptEditor({ isOpen, onClose, onSave }: PromptEditorProps): React.JSX.Element | null {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const configs = getMergedStyleConfigs();
  const customPrompts = loadCustomPrompts();

  useEffect(() => {
    if (isOpen) {
      // 初始化编辑状态，使用当前的自定义 prompts 或默认 prompts + 完整模板
      const initialEdits: Record<string, string> = {};
      configs.forEach((config) => {
        const customPrompt = customPrompts[config.name];
        if (customPrompt) {
          // 如果有自定义 prompt，直接使用
          initialEdits[config.name] = customPrompt;
        } else {
          // 否则使用默认 prompt + 添加完整模板格式
          initialEdits[config.name] = config.prompt + '\n\nUser: ${{input}}\n\nAssistant: <think>\n</think>';
        }
      });
      setEdits(initialEdits);
      setSearchTerm('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredConfigs = configs.filter((config) =>
    config.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    config.prompt.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSave = () => {
    // 只保存与默认值不同的 prompts
    const customizations: Record<string, string> = {};
    configs.forEach((config) => {
      const originalConfig = STYLE_CONFIGS.find((c) => c.name === config.name);
      if (originalConfig && edits[config.name] && edits[config.name] !== originalConfig.prompt) {
        customizations[config.name] = edits[config.name];
      }
    });
    saveCustomPrompts(customizations);
    onSave();
    onClose();
  };

  const handleReset = () => {
    if (confirm('确定要重置所有自定义 prompts 吗？这将恢复所有默认值。')) {
      resetCustomPrompts();
      const defaultEdits: Record<string, string> = {};
      configs.forEach((config) => {
        // 重置为默认 prompt + 完整模板格式
        defaultEdits[config.name] = config.prompt + '\n\nUser: ${{input}}\n\nAssistant: <think>\n</think>';
      });
      setEdits(defaultEdits);
      onSave();
    }
  };

  const handleResetSingle = (name: string) => {
    const originalConfig = STYLE_CONFIGS.find((c) => c.name === name);
    if (originalConfig) {
      setEdits((prev) => ({
        ...prev,
        // 重置为默认 prompt + 完整模板格式
        [name]: originalConfig.prompt + '\n\nUser: ${{input}}\n\nAssistant: <think>\n</think>',
      }));
    }
  };

  return (
    <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200">
      <Card className="w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl border border-gray-200/50 bg-white/95 backdrop-blur-xl">
        <div className="flex items-center justify-between p-6 border-b border-gray-200 shrink-0 bg-linear-to-r from-purple-50/50 to-pink-50/50">
          <div>
            <h2 className="text-2xl font-bold bg-linear-to-r from-primary-600 to-purple-600 bg-clip-text text-transparent">编辑 Prompt 模板</h2>
            <p className="text-sm text-gray-600 mt-1.5">
              修改每个风格的完整 prompt 模板，使用 <code className="px-2 py-0.5 rounded-lg bg-primary-100 text-primary-700 font-semibold border border-primary-200">$&#123;&#123;input&#125;&#125;</code> 作为用户输入的占位符
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={handleReset}
              variant="outline"
              size="sm"
              className="gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              重置全部
            </Button>
            <Button onClick={onClose} variant="ghost" size="icon">
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        <div className="p-6 border-b border-gray-200 shrink-0">
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <Sparkles className="h-4 w-4 text-gray-400" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索风格名称或 prompt 内容..."
              className="w-full pl-11 pr-4 py-3 rounded-xl border-2 border-gray-200 bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-primary-400 transition-all shadow-sm hover:shadow-md"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-linear-to-b from-gray-50/50 to-white">
          {filteredConfigs.map((config) => {
            const isCustomized = edits[config.name] !== config.prompt;
            const originalConfig = STYLE_CONFIGS.find((c) => c.name === config.name);
            const isDefault = edits[config.name] === originalConfig?.prompt;

            return (
              <Card key={config.name} className={cn(
                'border-2 bg-white shadow-sm hover:shadow-lg transition-all duration-300',
                isCustomized ? 'border-primary-300 ring-2 ring-primary-100' : 'border-gray-200 hover:border-gray-300'
              )}>
                <CardContent className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <span className="text-3xl shrink-0">{config.icon}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-lg font-bold text-gray-900">{config.name}</h3>
                          {isCustomized && (
                            <span className="text-xs px-3 py-1 rounded-full bg-linear-to-r from-primary-500 to-purple-500 text-white font-medium shadow-sm">
                              已自定义
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {!isDefault && (
                      <Button
                        onClick={() => handleResetSingle(config.name)}
                        variant="ghost"
                        size="sm"
                        className="shrink-0 gap-1.5 text-gray-500 hover:text-gray-900 hover:bg-gray-100"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        重置
                      </Button>
                    )}
                  </div>
                  <textarea
                    value={edits[config.name] || ''}
                    onChange={(e) =>
                      setEdits((prev) => ({
                        ...prev,
                        [config.name]: e.target.value,
                      }))
                    }
                    className="w-full min-h-[200px] px-4 py-3 rounded-xl border-2 border-gray-200 bg-gray-50/50 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-primary-400 focus:bg-white resize-y font-mono text-sm leading-relaxed transition-all shadow-sm"
                    placeholder="输入完整的 prompt 模板，使用 ${{input}} 作为用户输入的占位符..."
                  />
                  {isCustomized && (
                    <div className="mt-3 p-3 bg-linear-to-r from-purple-50 to-pink-50 rounded-xl border border-purple-200">
                      <p className="text-xs text-gray-700">
                        <span className="font-semibold text-primary-700">原始值：</span>
                        <span className="line-through opacity-60 ml-1">{originalConfig?.prompt}</span>
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
          {filteredConfigs.length === 0 && (
            <div className="text-center py-16">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gray-100 mb-4">
                <Sparkles className="h-8 w-8 text-gray-400" />
              </div>
              <p className="text-base text-gray-500">没有找到匹配的风格</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between p-6 border-t border-gray-200 shrink-0 bg-linear-to-r from-gray-50/50 to-white">
          <p className="text-sm text-gray-600">
            共 <span className="font-bold text-gray-900">{configs.length}</span> 个风格，已自定义 <span className="font-bold bg-linear-to-r from-primary-600 to-purple-600 bg-clip-text text-transparent">{Object.keys(edits).filter((name) => edits[name] !== STYLE_CONFIGS.find((c) => c.name === name)?.prompt).length}</span> 个
          </p>
          <div className="flex items-center gap-3">
            <Button onClick={onClose} variant="outline">
              取消
            </Button>
            <Button onClick={handleSave} variant="default">
              保存更改
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

// 主应用组件
function App(): React.JSX.Element {
  const [input, setInput] = useState('');
  const [results, setResults] = useState<GeneratedResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [isPromptEditorOpen, setIsPromptEditorOpen] = useState(false);
  const [styleConfigs, setStyleConfigs] = useState<StyleConfig[]>(getMergedStyleConfigs());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const resultsEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    resultsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (results.length > 0) {
      scrollToBottom();
    }
  }, [results]);

  // 当 prompts 更新时，刷新 style configs
  const handlePromptEditorSave = () => {
    setStyleConfigs(getMergedStyleConfigs());
  };

  const handleGenerate = async () => {
    if (!input.trim() || isLoading) return;

    setIsLoading(true);
    setResults([]);
    setCopiedIndex(null);
    abortControllerRef.current = new AbortController();

    try {
      await generateMultipleStyles({
        userInput: input.trim(),
        signal: abortControllerRef.current.signal,
        onUpdate: setResults,
      });
    } catch (error: any) {
      console.error('生成失败:', error);
      if (error.name === 'AbortError') {
        return;
      }
      alert(`生成失败: ${error.message || '未知错误'}`);
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
      inputRef.current?.focus();
    }
  };

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsLoading(false);
    }
  };

  const handleCopy = (content: string, index: number) => {
    navigator.clipboard.writeText(content);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleRegenerate = () => {
    if (input.trim()) {
      handleGenerate();
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleGenerate();
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-purple-50 via-pink-50 to-rose-50">
      {/* 装饰性背景元素 */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 right-0 w-96 h-96 bg-linear-to-br from-primary-200/30 to-purple-200/30 rounded-full blur-3xl"></div>
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-linear-to-tr from-pink-200/30 to-rose-200/30 rounded-full blur-3xl"></div>
      </div>

      {/* 设置按钮 - 固定在右上角 */}
      <div className="fixed top-6 right-6 z-50">
        <button
          onClick={() => setIsPromptEditorOpen(true)}
          className="group relative overflow-hidden rounded-2xl bg-white/80 backdrop-blur-xl p-3.5 text-gray-700 shadow-lg shadow-primary-500/10 hover:shadow-xl hover:shadow-primary-500/20 transition-all duration-300 hover:scale-105 border border-white/50"
          title="编辑 Prompt 模板"
          aria-label="编辑 Prompt 模板"
          type="button"
        >
          <div className="absolute inset-0 bg-linear-to-br from-primary-500/0 to-primary-500/0 group-hover:from-primary-500/10 group-hover:to-purple-500/10 transition-all duration-300"></div>
          <Settings className="h-5 w-5 transition-transform duration-300 group-hover:rotate-90 relative z-10" />
        </button>
      </div>

      {/* Prompt 编辑界面 */}
      <PromptEditor
        isOpen={isPromptEditorOpen}
        onClose={() => setIsPromptEditorOpen(false)}
        onSave={handlePromptEditorSave}
      />

      <div className="container mx-auto max-w-[1800px] px-4 sm:px-6 lg:px-8 pt-6 pb-32">
        {isLoading && results.length === 0 && (
          <div className="fixed inset-0 flex items-center justify-center pb-32 z-10">
            <Card className="shadow-2xl border border-gray-200/50 bg-white/90 backdrop-blur-xl animate-in fade-in slide-in-from-bottom-4 duration-500">
              <CardContent className="p-16 sm:p-20">
                <div className="flex flex-col items-center justify-center space-y-8">
                  <div className="relative">
                    <div className="absolute inset-0 rounded-full bg-linear-to-r from-primary-400 to-purple-400 opacity-20 blur-xl animate-pulse"></div>
                    <Loader2 className="h-16 w-16 sm:h-20 sm:w-20 animate-spin text-transparent bg-linear-to-r from-primary-500 to-purple-500 bg-clip-text" style={{ WebkitTextStroke: '2px currentColor' }} />
                  </div>
                  <div className="text-center space-y-3">
                    <p className="text-xl sm:text-2xl font-bold bg-linear-to-r from-primary-600 to-purple-600 bg-clip-text text-transparent">
                      正在生成 {getMergedStyleConfigs().length} 种语气转换...
                    </p>
                    <p className="text-base text-gray-600">AI 正在为您创作多种风格的表达</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div
                      className="h-2.5 w-2.5 rounded-full bg-linear-to-r from-primary-500 to-purple-500 animate-bounce shadow-lg shadow-primary-500/50"
                      style={{ animationDelay: '0ms' }}
                    />
                    <div
                      className="h-2.5 w-2.5 rounded-full bg-linear-to-r from-purple-500 to-pink-500 animate-bounce shadow-lg shadow-purple-500/50"
                      style={{ animationDelay: '150ms' }}
                    />
                    <div
                      className="h-2.5 w-2.5 rounded-full bg-linear-to-r from-pink-500 to-rose-500 animate-bounce shadow-lg shadow-pink-500/50"
                      style={{ animationDelay: '300ms' }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {results.length > 0 && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 relative z-10">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5">
              {results.map((result, index) => (
                <Card
                  key={result.index}
                  className={cn(
                    'group relative overflow-hidden hover:shadow-2xl transition-all duration-300 flex flex-col h-full',
                    'border-2 border-gray-200/50 bg-white/80 backdrop-blur-sm',
                    'hover:-translate-y-2 hover:scale-[1.03] hover:border-primary-300',
                    'animate-in fade-in slide-in-from-bottom-2 duration-500',
                  )}
                  style={{ animationDelay: `${index * 30}ms` }}
                >
                  <div
                    className={cn(
                      'absolute inset-0 bg-linear-to-br opacity-0 group-hover:opacity-10 transition-opacity duration-500',
                      result.color,
                    )}
                  />
                  <div
                    className={cn(
                      'absolute -right-10 -top-10 h-40 w-40 rounded-full bg-linear-to-br opacity-0 group-hover:opacity-20 transition-all duration-500 blur-3xl',
                      result.color,
                    )}
                  />

                  <CardContent className="relative p-6 flex flex-col flex-1 z-10">
                    <div className="flex items-center justify-between mb-5 shrink-0">
                      <div className="flex items-center space-x-3 min-w-0 flex-1">
                        <span className="text-3xl shrink-0 transition-transform duration-300 group-hover:scale-125 drop-shadow-md">
                          {result.icon}
                        </span>
                        <span
                          className={cn(
                            'text-sm font-bold px-4 py-1.5 rounded-full whitespace-nowrap shadow-lg',
                            'bg-linear-to-br text-white',
                            result.color,
                          )}
                        >
                          {result.style}
                        </span>
                        {!result.isComplete && (
                          <Loader2 className="h-4 w-4 animate-spin text-primary-600 shrink-0" />
                        )}
                      </div>
                      <button
                        onClick={() => handleCopy(result.content, result.index)}
                        className={cn(
                          'p-2.5 rounded-xl transition-all shrink-0 ml-2',
                          'hover:bg-linear-to-br hover:from-primary-50 hover:to-purple-50',
                          'hover:scale-110 active:scale-95',
                        )}
                        title="复制内容"
                        aria-label="复制内容"
                      >
                        {copiedIndex === result.index ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-500 animate-in zoom-in duration-200 drop-shadow-md" />
                        ) : (
                          <Copy className="h-5 w-5 text-gray-400 group-hover:text-primary-600 transition-colors" />
                        )}
                      </button>
                    </div>

                    <div className="flex-1 min-h-[130px] sm:min-h-[150px] overflow-hidden">
                      <p
                        className={cn(
                          'text-base leading-relaxed whitespace-pre-wrap wrap-break-word',
                          result.content ? 'text-gray-800' : 'text-gray-400 italic',
                        )}
                      >
                        {result.content || '⏳ 等待生成...'}
                      </p>
                    </div>

                    {result.isComplete && result.content && (
                      <div className="mt-4 pt-4 border-t border-gray-200 flex items-center justify-end">
                        <span className="text-xs text-gray-500 flex items-center gap-2 bg-emerald-50 px-3 py-1.5 rounded-full">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          生成完成
                        </span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {results.length > 0 && !isLoading && (
          <div className="mt-10 sm:mt-12 mb-6 flex flex-col items-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-500 relative z-10">
            <Button
              onClick={handleRegenerate}
              variant="outline"
              size="lg"
              className={cn(
                'px-10 py-6 rounded-2xl border-2 border-gray-300 bg-white/80 backdrop-blur-sm text-base font-semibold',
                'hover:bg-linear-to-r hover:from-primary-50 hover:to-purple-50 hover:border-primary-400 hover:text-primary-700',
                'transition-all hover:scale-105 hover:shadow-xl shadow-lg',
                'group',
              )}
            >
              <RefreshCw className="h-5 w-5 mr-3 group-hover:rotate-180 transition-transform duration-500" />
              <span>重新生成所有结果</span>
            </Button>
            <p className="text-sm text-gray-500 text-center bg-white/50 backdrop-blur-sm px-4 py-2 rounded-full">
              💡 将使用相同的输入重新生成所有 {getMergedStyleConfigs().length} 种语气转换
            </p>
          </div>
        )}

        <div ref={resultsEndRef} />

        {results.length === 0 && !isLoading && (
          <div className="fixed inset-0 flex items-center justify-center pb-32 pointer-events-none z-10">
            <div className="text-center space-y-8 animate-in fade-in duration-1000">
              <div className="flex justify-center gap-6 text-7xl">
                <span className="animate-bounce drop-shadow-lg" style={{ animationDelay: '0ms' }}>
                  💬
                </span>
                <span className="animate-bounce drop-shadow-lg" style={{ animationDelay: '150ms' }}>
                  ✨
                </span>
                <span className="animate-bounce drop-shadow-lg" style={{ animationDelay: '300ms' }}>
                  🎯
                </span>
              </div>
              <div className="space-y-4 bg-white/80 backdrop-blur-sm rounded-3xl p-8 shadow-xl border border-white/50">
                <p className="text-2xl font-bold bg-linear-to-r from-primary-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">
                  输入任何文本，AI 将为您生成多种语气转换
                </p>
                <p className="text-base text-gray-600">
                  支持职场、生活、方言、文学、网络等 {getMergedStyleConfigs().length} 种风格
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-2xl border-t border-gray-200/50">
        <div className="container mx-auto max-w-3xl px-4 py-6">
          <div className="relative flex items-center gap-3 px-5 py-3 rounded-3xl border-2 border-gray-200 bg-white shadow-xl hover:shadow-2xl hover:border-primary-300 focus-within:border-primary-400 focus-within:shadow-2xl focus-within:ring-4 focus-within:ring-primary-100 transition-all duration-300">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="输入您要说的话，开始 AI 创作之旅..."
              className="flex-1 min-h-[24px] max-h-[200px] py-2 bg-transparent text-gray-900 placeholder:text-gray-400 resize-none focus:outline-none text-[16px] leading-7"
              rows={1}
              style={{
                border: 'none',
                boxShadow: 'none',
              }}
            />
            {isLoading ? (
              <Button onClick={handleCancel} size="icon" variant="ghost" className="shrink-0 hover:bg-gray-100">
                <Loader2 className="h-5 w-5 animate-spin text-primary-600" />
              </Button>
            ) : (
              <Button
                onClick={handleGenerate}
                disabled={!input.trim() || isLoading}
                size="icon"
                variant="default"
                className="shrink-0 bg-linear-to-r from-primary-500 to-purple-500 hover:from-primary-600 hover:to-purple-600 shadow-lg shadow-primary-500/30 hover:shadow-xl hover:shadow-primary-500/40 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="h-5 w-5" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
