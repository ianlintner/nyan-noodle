import Phaser from 'phaser';
import { addFullscreenButton } from './fullscreen';
import {
  nativeFrameForScene,
  refreshNativeViews,
  renderScale,
  showNativeFrame,
} from './nativeView';

function sharpenText(object: Phaser.GameObjects.GameObject, scale: number): void {
  if (object instanceof Phaser.GameObjects.Text) {
    if (object.style.resolution !== scale) object.setResolution(scale);
  } else if (object instanceof Phaser.GameObjects.Container) {
    for (const child of object.list) sharpenText(child, scale);
  }
}

/**
 * Lets every scene keep its 480x270 layout while the canvas is drawn at the display's own
 * resolution. It scales the cameras, draws text at canvas resolution instead of enlarging an
 * 8px bitmap, and repeats both when the canvas resolution changes (full screen, a window
 * resize, or a move to a display with another pixel ratio) without restarting the scene.
 */
export class NativeViewPlugin extends Phaser.Plugins.ScenePlugin {
  override boot(): void {
    this.systems!.events.on(Phaser.Scenes.Events.START, this.onStart, this);
  }

  private onStart(): void {
    const { events, cameras, scale } = this.systems!;
    showNativeFrame(cameras.main);
    events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, this.onAdded, this);
    events.once(Phaser.Scenes.Events.CREATE, () => addFullscreenButton(this.scene!));
    scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, this.onAdded, this);
      scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
    });
  }

  private onAdded(object: Phaser.GameObjects.GameObject): void {
    sharpenText(object, renderScale(this.scene!));
  }

  private onResize(): void {
    const scene = this.scene!;
    // Portrait Prep switches native frame on rotation; re-centre instead of
    // re-applying the previous frame's view.
    const frame = nativeFrameForScene(scene);
    const scale = renderScale(scene);
    if (scene.cameras.main.width !== frame.width * scale) {
      showNativeFrame(scene.cameras.main);
    } else {
      refreshNativeViews(scene);
    }
    for (const object of scene.children.list) sharpenText(object, scale);
  }
}
