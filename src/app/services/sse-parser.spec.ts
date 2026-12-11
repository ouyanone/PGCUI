import { SseParser } from './sse-parser';

describe('SseParser', () => {
  let parser: SseParser;
  beforeEach(() => parser = new SseParser());

  it('two events in one chunk', () => {
    expect(parser.push('event: status\ndata: {"a":1}\n\nevent: done\ndata: {"b":2}\n\n')).toEqual([
      { event: 'status', data: '{"a":1}' }, { event: 'done', data: '{"b":2}' }]);
  });

  it('one event over three chunks', () => {
    expect(parser.push('eve')).toEqual([]);
    expect(parser.push('nt: text\ndata: {"te')).toEqual([]);
    expect(parser.push('xt":"hi"}\n\n')).toEqual([{ event: 'text', data: '{"text":"hi"}' }]);
  });

  it('accepts \\r\\n line ends, split anywhere', () => {
    expect(parser.push('event: text\r\ndata: x\r')).toEqual([]);
    expect(parser.push('\n\r\n')).toEqual([{ event: 'text', data: 'x' }]);
  });

  it('an unfinished event is not returned', () => {
    expect(parser.push('event: done\ndata: {"answer":"x"}\n')).toEqual([]);
  });
});
