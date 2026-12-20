const examStorage = new LocalStorage()

@Entry(examStorage)
@Component
struct ExamCard {
  @LocalStorageProp('hasSynced') hasSynced: boolean = false
  @LocalStorageProp('hasExam') hasExam: boolean = false
  @LocalStorageProp('examName') examName: string = ''
  @LocalStorageProp('daysText') daysText: string = ''
  @LocalStorageProp('showDaysUnit') showDaysUnit: boolean = false
  @LocalStorageProp('dateLabel') dateLabel: string = ''
  @LocalStorageProp('timeLabel') timeLabel: string = ''
  @LocalStorageProp('locationLabel') locationLabel: string = ''
  @LocalStorageProp('countLabel') countLabel: string = ''
  @LocalStorageProp('emptyText') emptyText: string = '打开 App 同步考试'

  build() {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text('考试提醒')
          .fontSize(15)
          .fontWeight(FontWeight.Bold)
          .fontColor('#18181B')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        if (this.countLabel.length > 0) {
          Text(this.countLabel)
            .fontSize(10)
            .fontWeight(FontWeight.Medium)
            .fontColor('#65A30D')
            .maxLines(1)
            .padding({ left: 7, right: 7, top: 2, bottom: 2 })
            .backgroundColor('#ECFCCB')
            .borderRadius(6)
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      if (!this.hasSynced || !this.hasExam) {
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
        Row({ space: 12 }) {
          Column({ space: 4 }) {
            Text(this.examName)
              .fontSize(15)
              .fontWeight(FontWeight.Medium)
              .fontColor('#18181B')
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            Text(
              this.timeLabel.length > 0
                ? `${this.dateLabel} · ${this.timeLabel}`
                : this.dateLabel
            )
              .fontSize(11)
              .fontColor('#71717A')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            if (this.locationLabel.length > 0) {
              Text(this.locationLabel)
                .fontSize(11)
                .fontColor('#71717A')
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
            }
          }
          .alignItems(HorizontalAlign.Start)
          .justifyContent(FlexAlign.Center)
          .layoutWeight(1)

          Row() {
            Text(this.daysText)
              .fontSize(38)
              .fontWeight(FontWeight.Bold)
              .fontColor('#65A30D')
              .maxLines(1)
            if (this.showDaysUnit) {
              Text('天')
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor('#65A30D')
                .margin({ left: 3, bottom: 5 })
            }
          }
          .alignItems(VerticalAlign.Bottom)
        }
        .layoutWeight(1)
        .width('100%')
        .alignItems(VerticalAlign.Center)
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
        params: { deepLink: 'ysuclient://exams' }
      })
    })
  }
}
