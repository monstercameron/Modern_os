import QtQml
import QtQml.Models
import qs.apps

// Every open window of the prototype's apps.
Instantiator {
    model: AppStore.instances

    delegate: AppWindow {
        required property var model

        appId: model.appId
        title_: model.title
        init: model.init
    }
}
