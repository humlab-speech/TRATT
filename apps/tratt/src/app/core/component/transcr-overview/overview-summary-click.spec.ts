import { describe, expect, it, jest } from '@jest/globals';
import { TranscrOverviewComponent } from './transcr-overview.component';

function clickOn(el: Element) {
  const self: any = {
    selectRow: jest.fn(),
    selectedRowChange: { emit: jest.fn() },
  };
  (TranscrOverviewComponent.prototype.onRowClick as Function).call(self, 0, {
    target: el,
  } as unknown as MouseEvent);
  return self;
}

function disclosure(): HTMLDetailsElement {
  const d = document.createElement('details');
  d.className = 'd-inline-block align-middle me-1 segment-validation';
  document.body.appendChild(d);
  return d;
}

describe('row click ignore list and the validation disclosure', () => {
  it('control: clicking a button in the row does not select it', () => {
    const self = clickOn(document.createElement('button'));
    expect(self.selectRow).not.toHaveBeenCalled();
  });

  it('clicking the disclosure summary must not select the row either', () => {
    const summary = document.createElement('summary');
    disclosure().appendChild(summary);
    const self = clickOn(summary);
    expect(self.selectRow).not.toHaveBeenCalled();
  });

  it('panel B: the whole disclosure is inert, including the list it expands to', () => {
    const ul = document.createElement('ul');
    const li = document.createElement('li');
    li.textContent = 'missing speaker';
    ul.appendChild(li);
    disclosure().appendChild(ul);
    const self = clickOn(li);
    expect(self.selectRow).not.toHaveBeenCalled();
  });

  it('panel B: a transcript that merely contains <summary> markup still selects the row', () => {
    const self = clickOn(document.createElement('summary'));
    expect(self.selectRow).toHaveBeenCalledWith(0, false);
  });
});
