"use client"

import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { cn } from "@/lib/utils"

type TabsValueContextValue = {
  value?: string
}

type TabsListContextValue = {
  registerTrigger: (value: string, node: HTMLButtonElement | null) => void
  enhanced: boolean
}

const TabsValueContext = React.createContext<TabsValueContextValue>({})
const TabsListContext = React.createContext<TabsListContextValue | null>(null)

function Tabs({
  className,
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = React.useState(defaultValue)

  const currentValue = isControlled ? value : internalValue

  const handleValueChange = React.useCallback(
    (nextValue: string) => {
      if (!isControlled) {
        setInternalValue(nextValue)
      }
      onValueChange?.(nextValue)
    },
    [isControlled, onValueChange]
  )

  return (
    <TabsValueContext.Provider value={{ value: currentValue }}>
      <TabsPrimitive.Root
        {...props}
        data-slot="tabs"
        className={cn("flex flex-col gap-2", className)}
        {...(!isControlled ? { defaultValue } : {})}
        {...(isControlled ? { value } : {})}
        onValueChange={handleValueChange}
      />
    </TabsValueContext.Provider>
  )
}

function TabsList({
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  const { value } = React.useContext(TabsValueContext)
  const listRef = React.useRef<HTMLDivElement | null>(null)
  const triggerRefs = React.useRef(new Map<string, HTMLButtonElement>())
  const frameRef = React.useRef<number | null>(null)
  const [indicatorStyle, setIndicatorStyle] = React.useState<React.CSSProperties>({
    opacity: 0,
  })

  const enhanced = !/\brounded-none\b|\bborder-b\b|\bbg-transparent\b/.test(className ?? "")

  const updateIndicator = React.useCallback(() => {
    if (!enhanced) {
      setIndicatorStyle({ opacity: 0 })
      return
    }

    const activeValue = value
    const listNode = listRef.current

    if (!listNode || !activeValue) {
      setIndicatorStyle({ opacity: 0 })
      return
    }

    const activeTrigger = triggerRefs.current.get(activeValue)
    if (!activeTrigger) {
      setIndicatorStyle({ opacity: 0 })
      return
    }

    setIndicatorStyle({
      width: activeTrigger.offsetWidth,
      height: activeTrigger.offsetHeight,
      top: activeTrigger.offsetTop,
      opacity: 1,
      transform: `translate3d(${activeTrigger.offsetLeft}px, 0, 0)`,
    })
  }, [enhanced, value])

  const scheduleIndicatorUpdate = React.useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current)
    }

    frameRef.current = requestAnimationFrame(() => {
      updateIndicator()
      frameRef.current = null
    })
  }, [updateIndicator])

  React.useLayoutEffect(() => {
    scheduleIndicatorUpdate()
  }, [scheduleIndicatorUpdate, children, value])

  React.useEffect(() => {
    const listNode = listRef.current
    if (!listNode) return

    const resizeObserver = new ResizeObserver(() => {
      scheduleIndicatorUpdate()
    })

    resizeObserver.observe(listNode)

    const activeTrigger = value ? triggerRefs.current.get(value) : null
    if (activeTrigger) {
      resizeObserver.observe(activeTrigger)
    }

    window.addEventListener("resize", scheduleIndicatorUpdate)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("resize", scheduleIndicatorUpdate)
    }
  }, [scheduleIndicatorUpdate, value])

  React.useEffect(() => {
    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current)
      }
    }
  }, [])

  const registerTrigger = React.useCallback(
    (triggerValue: string, node: HTMLButtonElement | null) => {
      if (node) {
        triggerRefs.current.set(triggerValue, node)
      } else {
        triggerRefs.current.delete(triggerValue)
      }

      scheduleIndicatorUpdate()
    },
    [scheduleIndicatorUpdate]
  )

  return (
    <TabsListContext.Provider value={{ registerTrigger, enhanced }}>
      <TabsPrimitive.List
        ref={listRef}
        data-slot="tabs-list"
        data-enhanced={enhanced ? "true" : "false"}
        className={cn(
          "text-muted-foreground inline-flex w-fit items-center justify-start",
          enhanced &&
            "relative isolate h-7 rounded-lg border border-border/70 bg-muted/50 p-0.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/5",
          !enhanced && "relative",
          className
        )}
        {...props}
      >
        {enhanced ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-0 rounded-md bg-background/96 shadow-[0_1px_2px_rgba(15,23,42,0.07),0_8px_18px_rgba(15,23,42,0.07)] transition-[transform,width,height,opacity,top] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-background/92 dark:shadow-[0_1px_2px_rgba(0,0,0,0.35),0_8px_18px_rgba(0,0,0,0.2)]"
            style={indicatorStyle}
          />
        ) : null}
        {children}
      </TabsPrimitive.List>
    </TabsListContext.Provider>
  )
}

function TabsTrigger({
  className,
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const listContext = React.useContext(TabsListContext)

  React.useLayoutEffect(() => {
    if (!listContext || typeof value !== "string") return

    listContext.registerTrigger(value, triggerRef.current)
    return () => {
      listContext.registerTrigger(value, null)
    }
  }, [listContext, value])

  return (
    <TabsPrimitive.Trigger
      ref={triggerRef}
      data-slot="tabs-trigger"
      data-enhanced={listContext?.enhanced ? "true" : "false"}
      value={value}
        className={cn(
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap border border-transparent font-medium transition-[color,transform,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-[3px] focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        listContext?.enhanced
          ? "relative z-10 h-6 rounded-md px-2.5 text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
          : "px-2 py-1 text-sm text-foreground dark:text-muted-foreground data-[state=active]:bg-background dark:data-[state=active]:text-foreground dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 data-[state=active]:shadow-sm",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
