<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { INSTRUMENTS, familyMembers } from '../lib/instruments';
  import { defaultImageTransform } from '../lib/image';
  import type { ImageLayer } from '../lib/types';

  let photoInput: HTMLInputElement | null = null;
  let drawingInput: HTMLInputElement | null = null;

  const images = $derived(store.state.imagesByInstrument[store.state.instrumentId] ?? []);
  const selectedImg = $derived<ImageLayer | null>(
    images.find((i) => i.id === store.state.ui.selectedImageId) ?? images[0] ?? null,
  );
  const family = $derived(familyMembers(store.state.spec.familyId));

  async function onPick(e: Event, kind: 'photo' | 'drawing') {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await store.addImageFile(file, kind);
    input.value = '';
  }

  function setImg(patch: Partial<ImageLayer>) {
    if (selectedImg) store.updateImage(selectedImg.id, patch);
  }

  function resetImgTransform() {
    if (!selectedImg) return;
    const t = defaultImageTransform(selectedImg.naturalW, selectedImg.naturalH);
    store.updateImage(selectedImg.id, t);
    store.toast('底图变换已恢复默认');
  }

  function commitBody() {
    store.updateBody({ ...store.state.spec.body });
  }
  function commitNeck() {
    store.updateNeck({ ...store.state.spec.neck });
  }
  function setBodyNum(key: string, e: Event) {
    const v = Number((e.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(v)) store.updateBody({ [key]: v } as never);
  }
  function setNeckNum(key: string, e: Event) {
    const v = Number((e.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(v)) store.updateNeck({ [key]: v } as never);
  }
</script>

<aside class="panel left">
  <!-- 乐器选择 / 同族切换（功能 9） -->
  <section class="section">
    <h3>乐器与同族切换</h3>
    <div class="field">
      <label>当前乐器（切换后保留音阶设置，只重定弦长）</label>
      <select
        value={store.state.instrumentId}
        onchange={(e) => store.switchInstrument((e.currentTarget as HTMLSelectElement).value)}
      >
        {#each ['erhu', 'pipa', 'guitar'] as fid}
          <optgroup label={INSTRUMENTS.find((i) => i.familyId === fid)?.familyName ?? fid}>
            {#each INSTRUMENTS.filter((i) => i.familyId === fid) as ins}
              <option value={ins.id}>{ins.name}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </div>
    <div class="chips">
      {#each family as ins}
        <button
          class="chip {ins.id === store.state.instrumentId ? 'active' : ''}"
          onclick={() => store.switchInstrument(ins.id)}
          title="切换到同族乐器「{ins.name}」"
        >
          {ins.name}
        </button>
      {/each}
    </div>
    <button class="btn sm ghost" onclick={() => store.resetInstrumentLayout()}>↺ 恢复该琴默认尺寸与排布</button>
  </section>

  <!-- 底图（功能 1） -->
  <section class="section">
    <h3>实物照片 / 结构图纸底图</h3>
    <div class="row wrap">
      <input bind:this={photoInput} type="file" accept="image/*" hidden onchange={(e) => onPick(e, 'photo')} />
      <input bind:this={drawingInput} type="file" accept="image/*" hidden onchange={(e) => onPick(e, 'drawing')} />
      <button class="btn sm" onclick={() => photoInput?.click()}>📷 照片</button>
      <button class="btn sm" onclick={() => drawingInput?.click()}>📐 图纸</button>
      <button class="btn sm" onclick={() => store.beginCalibration()}>📏 标定比例尺</button>
    </div>

    {#if images.length === 0}
      <p class="empty-note">
        尚未导入底图。导入厂商结构图纸后，矢量琴筒/琴杆轮廓会按尺寸铺在同一 mm 坐标系中；
        用「标定比例尺」在图上点两个已知尺寸位置，即可让照片/图纸与轮廓精确对位。
      </p>
    {:else}
      <div style="display:flex;flex-direction:column;gap:6px">
        {#each images as img}
          <div
            class="img-item {selectedImg?.id === img.id ? 'selected' : ''}"
            onclick={() => store.selectImage(img.id)}
            role="button"
            tabindex="0"
            onkeydown={(e) => e.key === 'Enter' && store.selectImage(img.id)}
          >
            <div class="img-head">
              <img class="img-thumb" src={img.dataUrl} alt={img.name} />
              <span class="img-name" title={img.name}>{img.name}</span>
              <span class={`img-tag ${img.kind}`}>{img.kind === 'photo' ? '照片' : '图纸'}</span>
              <button
                class="btn icon sm"
                title={img.visible ? '隐藏' : '显示'}
                onclick={(e) => { e.stopPropagation(); store.updateImage(img.id, { visible: !img.visible }); }}
              >{img.visible ? '👁' : '🚫'}</button>
              <button
                class="btn icon sm danger"
                title="删除底图"
                onclick={(e) => { e.stopPropagation(); store.removeImage(img.id); }}
              >🗑</button>
            </div>
            {#if selectedImg?.id === img.id}
              <div class="field">
                <label>不透明度 <span class="val">{Math.round(img.opacity * 100)}%</span></label>
                <input
                  type="range" min="0.1" max="1" step="0.01"
                  value={img.opacity}
                  oninput={(e) => setImg({ opacity: Number((e.currentTarget as HTMLInputElement).value) })}
                />
              </div>
              <div class="grid-2">
                <div class="field">
                  <label>比例尺 mm/px</label>
                  <input
                    type="number" min="0.0001" step="0.001"
                    value={img.mmPerPx.toFixed(4)}
                    onchange={(e) => setImg({ mmPerPx: Math.max(0.0001, Number((e.currentTarget as HTMLInputElement).value) || img.mmPerPx) })}
                  />
                </div>
                <div class="field">
                  <label>旋转 <span class="val">{Math.round((img.rotation * 180) / Math.PI)}°</span></label>
                  <input
                    type="range" min="-180" max="180" step="1"
                    value={Math.round((img.rotation * 180) / Math.PI)}
                    oninput={(e) => setImg({ rotation: (Number((e.currentTarget as HTMLInputElement).value) * Math.PI) / 180 })}
                  />
                </div>
              </div>
              <div class="row">
                <button class="btn sm ghost" onclick={(e) => { e.stopPropagation(); resetImgTransform(); }}>↺ 复位变换</button>
                <button class="btn sm" onclick={(e) => { e.stopPropagation(); store.beginCalibration(); }}>📏 重新标定</button>
              </div>
              <p class="hint" style="margin:0">提示：切到「🖼 底图对位」工具后，可在画布上直接拖动该图。</p>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </section>

  <!-- 图纸尺寸（功能 1：按图纸尺寸铺轮廓） -->
  <section class="section">
    <h3>图纸尺寸 · 轮廓参数 (mm)</h3>
    <div class="field">
      <label>琴筒轮廓形制</label>
      <select
        value={store.state.spec.body.shape}
        onchange={(e) => store.updateBody({ shape: (e.currentTarget as HTMLSelectElement).value as never })}
      >
        <option value="hexagon">六角琴筒（二胡）</option>
        <option value="pear">梨形音箱（琵琶）</option>
        <option value="round">圆形共鸣箱（阮/月琴）</option>
        <option value="guitar">带腰吉他形</option>
      </select>
    </div>
    <div class="grid-3">
      <div class="field">
        <label>箱长</label>
        <input type="number" min="40" step="1" value={store.state.spec.body.length} onchange={(e) => setBodyNum('length', e)} />
      </div>
      <div class="field">
        <label>箱宽</label>
        <input type="number" min="40" step="1" value={store.state.spec.body.width} onchange={(e) => setBodyNum('width', e)} />
      </div>
      <div class="field">
        <label>箱顶 Y</label>
        <input type="number" step="1" value={store.state.spec.body.uStart} onchange={(e) => setBodyNum('uStart', e)} />
      </div>
    </div>
    <div class="grid-3">
      <div class="field">
        <label>杆顶 Y</label>
        <input type="number" step="1" value={store.state.spec.neck.uTop} onchange={(e) => setNeckNum('uTop', e)} />
      </div>
      <div class="field">
        <label>杆底 Y</label>
        <input type="number" step="1" value={store.state.spec.neck.uBottom} onchange={(e) => setNeckNum('uBottom', e)} />
      </div>
      <div class="field">
        <label>琴头长</label>
        <input type="number" min="0" step="1" value={store.state.spec.neck.headLength} onchange={(e) => setNeckNum('headLength', e)} />
      </div>
    </div>
    <div class="grid-3">
      <div class="field">
        <label>枕端宽</label>
        <input type="number" min="5" step="1" value={store.state.spec.neck.wTop} onchange={(e) => setNeckNum('wTop', e)} />
      </div>
      <div class="field">
        <label>接箱宽</label>
        <input type="number" min="5" step="1" value={store.state.spec.neck.wBottom} onchange={(e) => setNeckNum('wBottom', e)} />
      </div>
      <div class="field">
        <label>琴头宽</label>
        <input type="number" min="10" step="1" value={store.state.spec.neck.headWidth} onchange={(e) => setNeckNum('headWidth', e)} />
      </div>
    </div>
    <p class="hint">修改尺寸后矢量轮廓与音孔比例即时重算；已锁定的手工点保持不动。</p>
  </section>

  <section class="section">
    <h3>操作流程</h3>
    <ol class="hint" style="padding-left:18px;margin:0;display:flex;flex-direction:column;gap:4px">
      <li>导入照片与图纸，标定比例尺并拖动对位</li>
      <li>拖动青色「上弦枕」与橙色「琴马」定出有效弦长</li>
      <li>选音阶调式，自动铺出音位标记</li>
      <li>调音孔比例与间距，必要时拖点校正（自动加锁留虚影）</li>
      <li>用图层开关 / 均匀性列表检查排布</li>
      <li>按部件导出 SVG / PNG / JSON 标记层</li>
    </ol>
  </section>
</aside>
