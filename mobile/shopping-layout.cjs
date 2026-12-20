module.exports=function(write){
  const row='android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1"';
  function text(id,width,label,color,size){
    return `<TextView android:id="@+id/${id}" android:layout_width="${width}" android:layout_height="match_parent"
      android:layout_weight="${width==='0dp'?1:0}" android:gravity="${width==='0dp'?'center_vertical|start':'center'}"
      android:text="${label}" android:textSize="${size}sp" android:textColor="@color/widget_${color}"
      android:maxLines="1" android:ellipsize="end" android:includeFontPadding="false"/>`;
  }
  write('res/layout/shopping_widget.xml',`<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent" android:layout_height="match_parent" android:orientation="vertical"
    android:paddingHorizontal="12dp" android:paddingVertical="6dp" android:background="@drawable/widget_panel">
    <LinearLayout ${row} android:orientation="horizontal" android:paddingStart="8dp">
      ${text('shopHeading','0dp','살 것  3   ·   예상 18,000원','accent',15)}
      ${text('shopNext','56dp','열기  ›','muted',13)}
    </LinearLayout>
    ${['우유  2팩','달걀  1판','☆  머그컵'].map((name,i)=>`<LinearLayout ${row} android:orientation="horizontal">
      ${text('shopCheck'+i,'42dp','○','complete',22)}
      ${text('shopItem'+i,'0dp',name,'ink',15)}
    </LinearLayout>`).join('')}
  </LinearLayout>`);
};
