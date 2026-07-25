# Indian Bank Logo CSS Recreation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the AnythingLLM logo system with a CSS-recreated Indian Bank logo displayed in all sidebar and login locations.

**Architecture:** Create a React component `IndianBankLogo` that renders the logo using CSS for the blue/yellow background split, Hindi/English text, and an embedded SVG for the center circular arrows icon. Replace all `<img src={logo}>` usage with this component.

**Tech Stack:** React, Tailwind CSS, SVG

## Global Constraints

- ESM everywhere (`type: "module"`)
- Tailwind CSS utility classes for styling
- Must work in both light and dark themes (logo is always the same - blue/yellow)
- Logo appears in: Sidebar (desktop/mobile), SettingsSidebar (desktop/mobile), DefaultChat welcome, Password modal login
- Center icon SVG located at /home/joe/code/ind/Logos/symbol.svg (copy to frontend/src/media/logo/indian-bank-symbol.svg)
- Run `yarn lint` from frontend/ after changes to verify no lint errors
- The original AnythingLLM logo images in frontend/src/media/logo/ should NOT be deleted (keep as fallback icons in other places)

---

### Task 1: Copy SVG Symbol to Media Folder and Create IndianBankLogo Component

**Files:**
- Create: `frontend/src/media/logo/indian-bank-symbol.svg` (copy from /home/joe/code/ind/Logos/symbol.svg)
- Create: `frontend/src/components/IndianBankLogo/index.jsx`

**Interfaces:**
- Props: `className` (optional string), `style` (optional object)
- Export: `IndianBankLogo` (default export)

- [ ] **Step 1: Copy the SVG file**

```bash
cp /home/joe/code/ind/Logos/symbol.svg /home/joe/code/ind/frontend/src/media/logo/indian-bank-symbol.svg
```

- [ ] **Step 2: Create the IndianBankLogo component file** `frontend/src/components/IndianBankLogo/index.jsx`:

```jsx
import IndianBankSymbol from "@/media/logo/indian-bank-symbol.svg";

export default function IndianBankLogo({ className = "", style = {} }) {
  return (
    <div
      className={`flex flex-col ${className}`}
      style={{ width: "100%", ...style }}
    >
      {/* Blue top section */}
      <div
        className="flex items-center justify-center gap-4 px-6 py-3"
        style={{ backgroundColor: "#1a3c8a" }}
      >
        {/* Hindi text */}
        <span
          className="text-white font-bold whitespace-nowrap"
          style={{ fontSize: "1.1rem", letterSpacing: "0.02em" }}
        >
          इंडियन बैंक
        </span>

        {/* Center symbol */}
        <img
          src={IndianBankSymbol}
          alt="Indian Bank Symbol"
          className="h-10 w-auto"
          style={{ filter: "brightness(0) invert(1)" }}
        />

        {/* English text */}
        <span
          className="text-white font-bold whitespace-nowrap"
          style={{ fontSize: "1.2rem", letterSpacing: "0.02em" }}
        >
          Indian Bank
        </span>
      </div>

      {/* Yellow bottom section */}
      <div
        className="w-full h-3"
        style={{ backgroundColor: "#ffd700" }}
      />
    </div>
  );
}
```

- [ ] **Step 3: Run lint check**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

---

### Task 2: Update LogoContext to Export Component

**Files:**
- Modify: `frontend/src/LogoContext.jsx`

**Interfaces:**
- Consumes: `IndianBankLogo` component (created in Task 1)
- Produces: `logo` (React element instead of URL string), `loginLogo` (React element)

Replace the entire file content with:

```jsx
import { createContext, useState } from "react";
import IndianBankLogo from "./components/IndianBankLogo";

export const LogoContext = createContext();

export function LogoProvider({ children }) {
  const [logo] = useState(<IndianBankLogo />);
  const [loginLogo] = useState(<IndianBankLogo />);
  const [isCustomLogo] = useState(false);

  return (
    <LogoContext.Provider value={{ logo, setLogo: () => {}, loginLogo, isCustomLogo }}>
      {children}
    </LogoContext.Provider>
  );
}
```

Remove the old imports of AnythingLLM PNGs (anything-llm.png, anything-llm-dark.png) and login-logo SVGs. Remove the `fetchInstanceLogo` function and the `REFETCH_LOGO_EVENT` constant. Keep `setLogo` in the provider value as a no-op `() => {}` to avoid breaking components that call it.

- [ ] **Step 1: Run lint**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

---

### Task 3: Update Sidebar Component

**Files:**
- Modify: `frontend/src/components/Sidebar/index.jsx`

**Interfaces:**
- Consumes: `logo` from `useLogo()` (now a React element from Task 2)

Replace all `<img src={logo} .../>` usages with `{logo}` (render the React element directly).

Three locations to update:

**Location 1 - Desktop sidebar (lines ~37-47):**
Replace:
```jsx
<Link to={paths.home()} aria-label="Home">
  <img
    src={logo}
    alt="Logo"
    className={`rounded max-h-[56px] object-contain transition-opacity duration-500 ${showSidebar ? "opacity-100" : "opacity-0"}`}
  />
</Link>
```
With:
```jsx
<Link to={paths.home()} aria-label="Home">
  <div className={`rounded max-h-[56px] transition-opacity duration-500 ${showSidebar ? "opacity-100" : "opacity-0"}`}>
    {logo}
  </div>
</Link>
```

**Location 2 - Mobile header (lines ~106-113):**
Replace:
```jsx
<div className="flex items-center justify-center flex-grow">
  <img
    src={logo}
    alt="Logo"
    className="block mx-auto h-6 w-auto"
    style={{ maxHeight: "40px", objectFit: "contain" }}
  />
</div>
```
With:
```jsx
<div className="flex items-center justify-center flex-grow">
  <div className="block mx-auto" style={{ maxHeight: "40px" }}>
    {logo}
  </div>
</div>
```

**Location 3 - Mobile drawer (lines ~136-143):**
Replace:
```jsx
<div className="flex shrink-1 w-fit items-center justify-start">
  <img
    src={logo}
    alt="Logo"
    className="rounded w-full max-h-[56px]"
    style={{ objectFit: "contain" }}
  />
</div>
```
With:
```jsx
<div className="flex shrink-1 w-fit items-center justify-start">
  <div className="rounded w-full max-h-[56px]">
    {logo}
  </div>
</div>
```

- [ ] **Step 1: Run lint**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

---

### Task 4: Update SettingsSidebar Component

**Files:**
- Modify: `frontend/src/components/SettingsSidebar/index.jsx`

**Interfaces:**
- Consumes: `logo` from `useLogo()` (now a React element from Task 2)

Same pattern as Task 3 - replace all `<img src={logo} .../>` with `{logo}`.

Three locations:

**Location 1 - Mobile header (lines ~59-66):**
Replace `<img src={logo} ...>` with `{logo}` inside a div.

**Location 2 - Mobile drawer (lines ~90-97):**
Replace `<img src={logo} ...>` with `{logo}` inside a div.

**Location 3 - Desktop (lines ~144-151):**
Replace `<img src={logo} ...>` with `{logo}` inside a div.

- [ ] **Step 1: Run lint**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

---

### Task 5: Update DefaultChat Welcome Screen

**Files:**
- Modify: `frontend/src/components/DefaultChat/index.jsx`

**Interfaces:**
- Consumes: `logo` from `useLogo()` (now a React element from Task 2)

Replace (lines ~77-81):
```jsx
<img
  src={logo}
  alt="Custom Logo"
  className="w-[200px] h-fit mb-5 rounded-lg"
/>
```
With:
```jsx
<div className="w-[200px] h-fit mb-5 rounded-lg">
  {logo}
</div>
```

- [ ] **Step 1: Run lint**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

---

### Task 6: Update Password Modal (Login Screen)

**Files:**
- Modify: `frontend/src/components/Modals/Password/index.jsx`

**Interfaces:**
- Consumes: `loginLogo` from `useLogo()` (now a React element from Task 2)

Replace (lines ~16-21):
```jsx
<img
  src={loginLogo}
  alt="Logo"
  className={`max-h-[80px] ${isCustomLogo ? "rounded-lg" : ""}`}
  style={{ objectFit: "contain" }}
/>
```
With:
```jsx
<div className={`max-h-[80px] ${isCustomLogo ? "rounded-lg" : ""}`} style={{ objectFit: "contain" }}>
  {loginLogo}
</div>
```

`isCustomLogo` is still destructured from useLogo - it will always be false now, but leave it for compatibility.

- [ ] **Step 1: Run lint**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

---

### Task 7: Simplify CustomLogo Settings Component

**Files:**
- Modify: `frontend/src/pages/GeneralSettings/Settings/components/CustomLogo/index.jsx`

Replace the entire content of CustomLogo/index.jsx with a simplified version that shows the Indian Bank logo as a static display and removes upload/remove functionality:

```jsx
import IndianBankLogo from "@/components/IndianBankLogo";

export default function CustomLogo() {
  return (
    <div className="flex flex-col gap-y-0.5 my-4">
      <p className="text-sm leading-6 font-semibold text-white">
        Brand Logo
      </p>
      <p className="text-xs text-white/60">
        The Indian Bank logo is displayed across the application.
      </p>
      <div className="mt-3 w-80">
        <IndianBankLogo />
      </div>
    </div>
  );
}
```

Keep the file at the same path so `Branding/index.jsx` import still works.

- [ ] **Step 1: Run lint**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

---

### Task 8: Final Verification

**Files:** None - verification only

- [ ] **Step 1: Run full lint check**

```bash
cd /home/joe/code/ind/frontend && yarn lint
```

Expected: No errors

- [ ] **Step 2: Verify build (if available)**

```bash
cd /home/joe/code/ind/frontend && yarn build 2>&1 | tail -20
```

Expected: No build errors

- [ ] **Step 3: Visual verification checklist**

Verify the logo appears correctly in all locations (run dev server and check):
- [ ] Desktop sidebar (top)
- [ ] Mobile sidebar header
- [ ] Mobile sidebar drawer
- [ ] Settings sidebar (desktop)
- [ ] Settings sidebar (mobile)
- [ ] DefaultChat welcome screen
- [ ] Password modal (login screen)

---

## Self-Review Checklist

1. **Spec coverage:** CSS recreation of Indian Bank logo ✓, blue/yellow background ✓, Hindi text ✓, English text ✓, center symbol √2. **Placeholder scan:** No TBD/TODO items. All steps have concrete code.
3. **Type consistency:** `logo` and `loginLogo` are now React elements (JSX), not strings. All consuming components updated to render `{logo}` instead of `<img src={logo}>`.
4. **Missing items:** None identified.
