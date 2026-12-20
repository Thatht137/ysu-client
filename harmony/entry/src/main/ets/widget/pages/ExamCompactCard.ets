const examCompactStorage = new LocalStorage()

@Entry(examCompactStorage)
@Component
struct ExamCompactCard {
  @LocalStorageProp('hasSynced') hasSynced: boolean = false
  @LocalStorageProp('hasExam') hasExam: boolean = false
  @LocalStorageProp('examName') examName: string = ''
  @LocalStorageProp('daysText') daysText: string = ''
  @LocalStorageProp('showDaysUnit') showDaysUnit: boolean = false
  @LocalStorageProp('dateLabel') dateLabel: string = ''
  @LocalStorageProp('timeLabel') timeLabel: string = ''
  @LocalStorageProp('locationLabel') locationLabel: string = ''
  @LocalStorageProp('countLabel') countLabel: string = ''
  @LocalStorageProp('emptyText') emptyText: string = ''

  build() {
    Column() {
      Row() {
        Text('考试提醒')
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor('#71717A')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        Text(this.countLabel)
          .fontSize(10)
          .fontColor('#65A30D')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .margin({ left: 6 })
      }
      .width('100%')

      if (!this.hasSynced || !this.hasExam) {
        Column() {
          Text(this.emptyText)
            .fontSize(12)
            .fontColor('#71717A')
            .textAlign(TextAlign.Center)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .layoutWeight(1)
        .width('100%')
        .justifyContent(FlexAlign.Center)
      } else {
        Row() {
          Text(this.daysText)
            .fontSize(34)
            .fontWeight(FontWeight.Bold)
            .fontColor('#65A30D')
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          if (this.showDaysUnit) {
            Text('天')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor('#65A30D')
              .margin({ left: 3, bottom: 4 })
          }
        }
        .alignItems(VerticalAlign.Bottom)
        .margin({ top: 6 })

        Text(this.examName)
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor('#18181B')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .margin({ top: 4 })

        Text(this.dateLabel)
          .fontSize(10)
          .fontColor('#71717A')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .margin({ top: 4 })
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
