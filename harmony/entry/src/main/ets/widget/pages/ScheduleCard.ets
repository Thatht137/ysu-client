import { ScheduleCardCourseItem } from '../../widgets/WidgetFormatter'

const scheduleStorage = new LocalStorage()

@Entry(scheduleStorage)
@Component
struct ScheduleCard {
  @LocalStorageProp('title') title: string = '今日日程'
  @LocalStorageProp('weekLabel') weekLabel: string = ''
  @LocalStorageProp('dateLabel') dateLabel: string = ''
  @LocalStorageProp('hasSynced') hasSynced: boolean = false
  @LocalStorageProp('isEmpty') isEmpty: boolean = true
  @LocalStorageProp('emptyText') emptyText: string = '打开 App 同步日程'
  @LocalStorageProp('courseCount') courseCount: number = 0
  @LocalStorageProp('courses') courses: Array<ScheduleCardCourseItem> = []

  build() {
    Column({ space: 8 }) {
      Row({ space: 6 }) {
        Text(this.title)
          .fontSize(15)
          .fontWeight(FontWeight.Bold)
          .fontColor('#18181B')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        if (this.dateLabel.length > 0) {
          Text(this.dateLabel)
            .fontSize(11)
            .fontColor('#71717A')
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .layoutWeight(1)
        } else {
          Blank()
        }
        if (this.weekLabel.length > 0) {
          Text(this.weekLabel)
            .fontSize(10)
            .fontWeight(FontWeight.Medium)
            .fontColor('#65A30D')
            .padding({ left: 7, right: 7, top: 2, bottom: 2 })
            .backgroundColor('#ECFCCB')
            .borderRadius(6)
            .maxLines(1)
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      if (!this.hasSynced || this.isEmpty) {
        Column() {
          Text(this.emptyText)
            .fontSize(13)
            .fontColor('#71717A')
            .textAlign(TextAlign.Center)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .layoutWeight(1)
        .width('100%')
        .justifyContent(FlexAlign.Center)
      } else {
        Column({ space: 6 }) {
          ForEach(this.courses.slice(0, 3), (item: ScheduleCardCourseItem, index: number) => {
            Row({ space: 8 }) {
              Column()
                .width(3)
                .height(28)
                .backgroundColor(item.accentColor)
                .borderRadius(2)
              Column({ space: 2 }) {
                Row({ space: 6 }) {
                  Text(item.name)
                    .fontSize(13)
                    .fontWeight(FontWeight.Medium)
                    .fontColor('#18181B')
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                    .layoutWeight(1)
                  if (item.timeText.length > 0) {
                    Text(item.timeText)
                      .fontSize(10)
                      .fontColor('#71717A')
                      .maxLines(1)
                  }
                }
                .width('100%')
                Text(
                  item.classroom.length > 0
                    ? `${item.classroom} · ${item.sectionText}`
                    : item.sectionText
                )
                  .fontSize(10)
                  .fontColor('#71717A')
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
            }
            .width('100%')
            .alignItems(VerticalAlign.Center)
          }, (item: ScheduleCardCourseItem, index: number) => `${index}-${item.name}-${item.timeText}`)
        }
        .layoutWeight(1)
        .width('100%')
        .justifyContent(FlexAlign.Start)
      }
    }
    .width('100%')
    .height('100%')
    .padding(14)
    .alignItems(HorizontalAlign.Start)
    .backgroundColor('#FFFFFF')
    .onClick(() => {
      postCardAction(this, {
        action: 'router',
        abilityName: 'EntryAbility',
        params: { deepLink: 'ysuclient://schedule' }
      })
    })
  }
}
