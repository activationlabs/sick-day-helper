import { useEffect, useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';

type Props = Omit<ComponentProps<typeof Input>, 'onChange' | 'value' | 'type'> & {
  value: string | number;
  onValue: (v: string) => void;
};

/** Keep only digits and one decimal point: no minus sign, no exponent. */
export function cleanNumber(raw: string): string {
  const s = raw.replace(/[^\d.]/g, '');
  const i = s.indexOf('.');
  return i === -1 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
}

/**
 * Numeric input that only accepts zero or positive numbers.
 * Uses a text field with a decimal keypad so the browser can't sneak in "-" or "e".
 */
export function NumInput({ value, onValue, ...rest }: Props) {
  // Local text so a half-typed decimal like "2." isn't lost when the parent stores a number.
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== Number(value) || (value === '' && text !== '')) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      onKeyDown={(e) => {
        if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
      }}
      onChange={(e) => {
        const v = cleanNumber(e.target.value);
        setText(v);
        onValue(v);
      }}
    />
  );
}
