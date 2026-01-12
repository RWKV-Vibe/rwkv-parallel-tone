import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, Copy, CheckCircle2, Loader2, RefreshCw, Moon, Sun } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { STYLE_CONFIGS } from './utils';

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
  apiUrl: 'http://192.168.0.157:8001/v1/chat/completions',
  password: 'rwkv7_7.2b_webgen',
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
  return STYLE_CONFIGS.map(
    (config) => `User: ${config.prompt}\n内容：${userInput}\n\nAssistant：<think>\n</think>`,
  );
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

  const initialResults: GeneratedResult[] = Array.from(
    { length: STYLE_CONFIGS.length },
    (_, i) => ({
      index: i,
      style: STYLE_CONFIGS[i].name,
      content: '',
      isComplete: false,
      color: STYLE_CONFIGS[i].color,
      icon: STYLE_CONFIGS[i].icon,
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

// 主应用组件
function App(): React.JSX.Element {
  const [input, setInput] = useState('');
  const [results, setResults] = useState<GeneratedResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const resultsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
    const initialTheme = (savedTheme || systemTheme) as 'light' | 'dark';
    setTheme(initialTheme);
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(initialTheme);
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    localStorage.setItem('theme', newTheme);
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(newTheme);
  };

  const scrollToBottom = () => {
    resultsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (results.length > 0) {
      scrollToBottom();
    }
  }, [results]);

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
    <div className="min-h-screen bg-background">
      {/* 主题切换按钮 - 固定在右上角 */}
      <button
        onClick={toggleTheme}
        className="fixed top-4 right-4 z-50 group overflow-hidden rounded-xl border border-border/50 bg-card/80 backdrop-blur-sm p-2.5 text-foreground shadow-sm transition-all duration-500 ease-out hover:border-primary-400/40 hover:shadow-md hover:scale-105"
        title={theme === 'light' ? '切换到深色模式' : '切换到浅色模式'}
        aria-label="切换主题"
        type="button"
      >
        <div className="absolute inset-0 bg-linear-to-br from-primary-500/10 to-primary-600/10 opacity-0 transition-opacity duration-500 ease-out group-hover:opacity-100"></div>
        {theme === 'light' ? (
          <Moon className="h-5 w-5 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110 relative z-10" />
        ) : (
          <Sun className="h-5 w-5 transition-transform duration-300 group-hover:rotate-90 group-hover:scale-110 relative z-10" />
        )}
      </button>

      <div className="container mx-auto max-w-[1800px] px-4 sm:px-6 lg:px-8 pt-6 pb-32">
        {isLoading && results.length === 0 && (
          <div className="fixed inset-0 flex items-center justify-center pb-32">
            <Card className="shadow-xl border-0 bg-card/50 backdrop-blur-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
              <CardContent className="p-12 sm:p-16">
                <div className="flex flex-col items-center justify-center space-y-6">
                  <div className="relative">
                    <Loader2 className="h-14 w-14 sm:h-16 sm:w-16 animate-spin text-primary" />
                    <div className="absolute inset-0 h-14 w-14 sm:h-16 sm:w-16 animate-ping text-primary/30">
                      <Sparkles className="h-full w-full" />
                    </div>
                  </div>
                  <div className="text-center space-y-2">
                    <p className="text-lg sm:text-xl font-semibold text-foreground">
                      正在生成 {STYLE_CONFIGS.length} 种语气转换...
                    </p>
                    <p className="text-base text-muted-foreground">AI 正在为您创作多种风格的表达</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className="h-2 w-2 rounded-full bg-primary animate-bounce"
                      style={{ animationDelay: '0ms' }}
                    />
                    <div
                      className="h-2 w-2 rounded-full bg-primary animate-bounce"
                      style={{ animationDelay: '150ms' }}
                    />
                    <div
                      className="h-2 w-2 rounded-full bg-primary animate-bounce"
                      style={{ animationDelay: '300ms' }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {results.length > 0 && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-5">
              {results.map((result, index) => (
                <Card
                  key={result.index}
                  className={cn(
                    'group relative overflow-hidden hover:shadow-2xl transition-all duration-300 flex flex-col h-full border-0',
                    'hover:-translate-y-1 hover:scale-[1.02]',
                    'animate-in fade-in slide-in-from-bottom-2 duration-500',
                  )}
                  style={{ animationDelay: `${index * 30}ms` }}
                >
                  <div
                    className={cn(
                      'absolute inset-0 bg-linear-to-br opacity-5 group-hover:opacity-10 transition-opacity',
                      result.color,
                    )}
                  />
                  <div
                    className={cn(
                      'absolute -right-10 -top-10 h-32 w-32 rounded-full bg-linear-to-br opacity-0 group-hover:opacity-20 transition-opacity blur-2xl',
                      result.color,
                    )}
                  />

                  <CardContent className="relative p-5 sm:p-6 flex flex-col flex-1 z-10">
                    <div className="flex items-center justify-between mb-4 shrink-0">
                      <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                        <span className="text-2xl shrink-0 transition-transform group-hover:scale-110">
                          {result.icon}
                        </span>
                        <span
                          className={cn(
                            'text-sm font-bold px-3.5 py-1.5 rounded-lg whitespace-nowrap shadow-sm',
                            'bg-linear-to-br text-white',
                            result.color,
                          )}
                        >
                          {result.style}
                        </span>
                        {!result.isComplete && (
                          <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                        )}
                      </div>
                      <button
                        onClick={() => handleCopy(result.content, result.index)}
                        className={cn(
                          'p-2 rounded-lg transition-all shrink-0 ml-2',
                          'hover:bg-primary/10',
                          'hover:scale-110 active:scale-95',
                        )}
                        title="复制内容"
                        aria-label="复制内容"
                      >
                        {copiedIndex === result.index ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-500 animate-in zoom-in duration-200" />
                        ) : (
                          <Copy className="h-5 w-5 text-muted-foreground group-hover:text-foreground transition-colors" />
                        )}
                      </button>
                    </div>

                    <div className="flex-1 min-h-[120px] sm:min-h-[140px] overflow-hidden">
                      <p
                        className={cn(
                          'text-base leading-relaxed whitespace-pre-wrap wrap-break-word',
                          result.content ? 'text-foreground' : 'text-muted-foreground italic',
                        )}
                      >
                        {result.content || '⏳ 等待生成...'}
                      </p>
                    </div>

                    {result.isComplete && result.content && (
                      <div className="mt-4 pt-3 border-t border-border/50 flex items-center justify-end">
                        <span className="text-sm text-muted-foreground flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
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
          <div className="mt-8 sm:mt-10 mb-4 flex flex-col items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Button
              onClick={handleRegenerate}
              variant="outline"
              size="lg"
              className={cn(
                'px-8 py-5 rounded-2xl border-2 text-base',
                'hover:bg-primary/5 hover:border-primary/50 hover:text-primary',
                'transition-all hover:scale-105 hover:shadow-lg',
                'group',
              )}
            >
              <RefreshCw className="h-5 w-5 mr-2.5 group-hover:rotate-180 transition-transform duration-500" />
              <span className="font-medium">重新生成所有结果</span>
            </Button>
            <p className="text-sm text-muted-foreground text-center">
              💡 将使用相同的输入重新生成所有 {STYLE_CONFIGS.length} 种语气转换
            </p>
          </div>
        )}

        <div ref={resultsEndRef} />

        {results.length === 0 && !isLoading && (
          <div className="fixed inset-0 flex items-center justify-center pb-32 pointer-events-none">
            <div className="text-center space-y-6 animate-in fade-in duration-1000">
              <div className="flex justify-center gap-5 text-6xl opacity-40">
                <span className="animate-bounce" style={{ animationDelay: '0ms' }}>
                  💬
                </span>
                <span className="animate-bounce" style={{ animationDelay: '150ms' }}>
                  ✨
                </span>
                <span className="animate-bounce" style={{ animationDelay: '300ms' }}>
                  🎯
                </span>
              </div>
              <div className="space-y-3">
                <p className="text-lg text-foreground/80 font-medium">
                  输入任何文本，AI 将为您生成多种语气转换
                </p>
                <p className="text-base text-muted-foreground">
                  支持职场、生活、方言、文学、网络等 {STYLE_CONFIGS.length} 种风格
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-50 bg-background/95 backdrop-blur-xl">
        <div className="container mx-auto max-w-3xl px-4 py-5">
          <div className="relative flex items-center gap-2 px-4 py-2 rounded-3xl border border-border/50 bg-background shadow-sm hover:border-primary-200 focus-within:border-primary-300 transition-colors">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="输入您要说的话..."
              className="flex-1 min-h-[24px] max-h-[200px] py-2 bg-transparent text-foreground placeholder:text-muted-foreground/60 resize-none focus:outline-none text-[15px] leading-6"
              rows={1}
              style={{
                border: 'none',
                boxShadow: 'none',
              }}
            />
            {isLoading ? (
              <Button onClick={handleCancel} size="icon" variant="ghost" className="shrink-0">
                <Loader2 className="h-5 w-5 animate-spin text-primary-500" />
              </Button>
            ) : (
              <Button
                onClick={handleGenerate}
                disabled={!input.trim() || isLoading}
                size="icon"
                variant="default"
                className="shrink-0 shadow-primary-500/30"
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
